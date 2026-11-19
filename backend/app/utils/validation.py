"""GeoTIFF inspection and validation for custom uploads.

Policy: reject unsupported or ambiguous inputs rather than silently producing misleading
predictions. The model needs four uint16 bands (red, green, blue, near-infrared). If the file's
band metadata identifies those bands we say so; if not, the caller must confirm the mapping.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import rasterio

from app.config import Settings
from app.utils.errors import ApiProblem
from ml.config import BAND_ORDER, RAW_DTYPE

MIN_SIDE = 16
_TIFF_MAGIC = (b"II*\x00", b"MM\x00*", b"II+\x00", b"MM\x00+")
_ROLE_NAMES = {
    "red": {"red", "b4", "band4", "b04", "srb4"},
    "green": {"green", "b3", "band3", "b03", "srb3"},
    "blue": {"blue", "b2", "band2", "b02", "srb2"},
    "nir": {"nir", "nearinfrared", "b5", "band5", "b05", "srb5"},
}


def safe_filename(name: str | None, default: str = "upload.tif") -> str:
    base = Path((name or "").replace("\\", "/")).name
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base).strip("._")[:100]
    return cleaned or default


def looks_like_tiff(head: bytes) -> bool:
    return head[:4] in _TIFF_MAGIC


@dataclass
class RasterInfo:
    width: int
    height: int
    count: int
    dtypes: list[str]
    descriptions: list[str | None]
    nodata: float | None
    crs: str | None
    transform: list[float] | None
    pixel_size: list[float] | None
    sensor: str | None
    suggested_band_map: list[int] | None
    band_map_source: str  # "metadata" | "unspecified"
    warnings: list[str] = field(default_factory=list)


def _norm(text: str | None) -> str:
    return re.sub(r"[\s_\-]", "", (text or "").lower())


def suggest_band_map(descriptions: list[str | None]) -> list[int] | None:
    """1-based indices [red, green, blue, nir] if band descriptions identify every role once."""
    found: dict[str, int] = {}
    for idx, desc in enumerate(descriptions, start=1):
        for role, names in _ROLE_NAMES.items():
            if _norm(desc) in names:
                if role in found:
                    return None  # ambiguous: role appears twice
                found[role] = idx
    return [found[r] for r in BAND_ORDER] if len(found) == 4 else None


def inspect_geotiff(path: Path) -> RasterInfo:
    try:
        with rasterio.open(path) as src:
            tags = src.tags()
            crs = src.crs.to_string() if src.crs else None
            transform = (
                list(src.transform)[:6]
                if src.crs or src.transform != rasterio.Affine.identity()
                else None
            )
            descriptions = list(src.descriptions)
            suggested = suggest_band_map(descriptions)
            sensor = next(
                (tags[k] for k in ("SPACECRAFT_ID", "SENSOR_ID", "PLATFORM") if k in tags), None
            )
            info = RasterInfo(
                width=src.width,
                height=src.height,
                count=src.count,
                dtypes=list(src.dtypes),
                descriptions=descriptions,
                nodata=src.nodata,
                crs=crs,
                transform=transform,
                pixel_size=[abs(src.res[0]), abs(src.res[1])] if transform else None,
                sensor=sensor,
                suggested_band_map=suggested,
                band_map_source="metadata" if suggested else "unspecified",
            )
    except rasterio.errors.RasterioError as exc:
        raise ApiProblem(422, "The file could not be read as a GeoTIFF.") from exc
    if info.crs is None:
        info.warnings.append(
            "No coordinate reference system found; results will not be georeferenced."
        )
    return info


def check_dimensions(info: RasterInfo, settings: Settings) -> None:
    if info.width < MIN_SIDE or info.height < MIN_SIDE:
        raise ApiProblem(
            422,
            f"Image is too small ({info.width}x{info.height}); minimum is {MIN_SIDE}px per side.",
        )
    if info.width * info.height > settings.max_image_pixels:
        raise ApiProblem(
            413,
            f"Image has {info.width * info.height:,} pixels; this server accepts at most "
            f"{settings.max_image_pixels:,} ({int(settings.max_image_pixels**0.5)}x"
            f"{int(settings.max_image_pixels**0.5)}).",
        )
    if info.count < 4:
        raise ApiProblem(
            422,
            f"The model needs four bands (red, green, blue, near-infrared); this file has {info.count}. "
            "Ordinary RGB images are not valid input.",
        )


def validate_band_map(info: RasterInfo, band_map: list[int], confirmed: bool) -> None:
    if len(band_map) != 4 or len(set(band_map)) != 4:
        raise ApiProblem(422, "Select four different bands: red, green, blue and near-infrared.")
    if any(b < 1 or b > info.count for b in band_map):
        raise ApiProblem(422, f"Band numbers must be between 1 and {info.count}.")
    for b in band_map:
        if info.dtypes[b - 1] != RAW_DTYPE:
            raise ApiProblem(
                422,
                f"Band {b} is {info.dtypes[b - 1]}; the model requires 16-bit unsigned digital numbers "
                f"({RAW_DTYPE}), as in Landsat 8 Level-1 data.",
            )
    if info.band_map_source == "unspecified" and not confirmed:
        raise ApiProblem(
            422,
            "The file's metadata does not identify its bands. Confirm which bands are red, green, blue "
            "and near-infrared before running the analysis.",
        )


def read_model_bands(path: Path, band_map: list[int], nodata: float | None) -> np.ndarray:
    """Read the selected bands as ``(4, H, W)`` uint16 in model order; nodata -> 0."""
    with rasterio.open(path) as src:
        raw = src.read(band_map)
    if raw.dtype != np.dtype(RAW_DTYPE):
        raise ApiProblem(422, f"Expected {RAW_DTYPE} data, got {raw.dtype}.")
    if nodata is not None and nodata != 0:
        raw[:, np.all(raw == nodata, axis=0)] = 0
    return raw


def value_range_warnings(raw: np.ndarray) -> list[str]:
    valid = np.any(raw != 0, axis=0)
    if not valid.any():
        raise ApiProblem(422, "The image contains no valid (non-zero) pixels.")
    sample = raw[:, valid][:, :: max(1, int(valid.sum() // 100_000))]
    p99 = float(np.percentile(sample, 99))
    warnings = []
    if p99 < 1000:
        warnings.append(
            "Pixel values are unusually low for Landsat 8 digital numbers (99th percentile "
            f"{p99:.0f}); predictions may be unreliable."
        )
    return warnings
