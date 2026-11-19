from __future__ import annotations

from datetime import UTC, datetime

import rasterio
from fastapi import APIRouter, Depends, File, Query, Request, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from rasterio.enums import Resampling

from app.api.deps import get_analyses, get_store, prediction_slot
from app.config import Settings, get_settings
from app.schemas.request import PredictRequest
from app.schemas.response import AnalysisResponse, UploadResponse
from app.services import image_service as imgs
from app.services.analysis_service import AnalysisService
from app.utils.errors import ApiProblem
from app.utils.file_manager import TempStore, read_json, write_json
from app.utils.validation import (
    check_dimensions,
    inspect_geotiff,
    looks_like_tiff,
    read_model_bands,
    safe_filename,
    validate_band_map,
    value_range_warnings,
)
from ml.config import BAND_ORDER

router = APIRouter(tags=["prediction"])
CHUNK = 1 << 20
PREVIEW_MAX = 512
IMAGE_HEADERS = {"Cache-Control": "private, max-age=300"}


@router.post("/uploads", response_model=UploadResponse, summary="Upload a GeoTIFF and inspect it")
async def upload_geotiff(
    request: Request,
    file: UploadFile = File(...),
    settings: Settings = Depends(get_settings),
    store: TempStore = Depends(get_store),
) -> UploadResponse:
    filename = safe_filename(file.filename)
    if not filename.lower().endswith((".tif", ".tiff")):
        raise ApiProblem(415, "Only GeoTIFF files (.tif, .tiff) are supported.")
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > settings.max_upload_bytes + 4096:
        raise ApiProblem(413, f"File is larger than the {settings.max_upload_mb} MB upload limit.")

    upload_id, path = store.create("upload")
    target = path / "input.tif"
    try:
        size = 0
        with target.open("wb") as out:
            while block := await file.read(CHUNK):
                if size == 0 and not looks_like_tiff(block):
                    raise ApiProblem(415, "The file is not a TIFF image.")
                size += len(block)
                if size > settings.max_upload_bytes:
                    raise ApiProblem(
                        413, f"File is larger than the {settings.max_upload_mb} MB upload limit."
                    )
                out.write(block)
        if size == 0:
            raise ApiProblem(422, "The uploaded file is empty.")
        info = await run_in_threadpool(inspect_geotiff, target)
        check_dimensions(info, settings)
    except Exception:
        store.delete(path)
        raise
    write_json(path / "meta.json", {"filename": filename})
    return UploadResponse(
        upload_id=upload_id,
        filename=filename,
        width=info.width,
        height=info.height,
        band_count=info.count,
        dtypes=info.dtypes,
        band_descriptions=info.descriptions,
        nodata=info.nodata,
        crs=info.crs,
        pixel_size=info.pixel_size,
        sensor=info.sensor,
        suggested_band_map=info.suggested_band_map,
        band_map_source=info.band_map_source,
        band_order=list(BAND_ORDER),
        warnings=info.warnings,
        expires_at=datetime.fromtimestamp(store.expires_at(path), UTC).isoformat(
            timespec="seconds"
        ),
    )


def _preview_bytes(path, bands: list[int]) -> bytes:
    with rasterio.open(path) as src:
        if any(b < 1 or b > src.count for b in bands):
            raise ApiProblem(422, f"Band numbers must be between 1 and {src.count}.")
        scale = min(1.0, PREVIEW_MAX / max(src.width, src.height))
        h, w = max(1, int(src.height * scale)), max(1, int(src.width * scale))
        data = src.read(bands, out_shape=(len(bands), h, w), resampling=Resampling.average)
    return imgs.preview_png(data)


@router.get("/uploads/{upload_id}/preview", summary="Downsampled preview of selected band(s)")
async def upload_preview(
    upload_id: str,
    bands: str = Query(
        "1,2,3", description="One band (grayscale) or three bands (R,G,B), 1-based."
    ),
    store: TempStore = Depends(get_store),
) -> Response:
    path = store.get("upload", upload_id)
    if path is None:
        raise ApiProblem(404, "Upload not found or expired.")
    try:
        idx = [int(b) for b in bands.split(",")]
    except ValueError as exc:
        raise ApiProblem(422, "bands must be comma-separated integers.") from exc
    if len(idx) not in (1, 3):
        raise ApiProblem(422, "Select one band (grayscale) or three bands (R,G,B).")
    png = await run_in_threadpool(_preview_bytes, path / "input.tif", idx)
    return Response(png, media_type="image/png", headers=IMAGE_HEADERS)


@router.post(
    "/predict", response_model=AnalysisResponse, summary="Analyze a previously uploaded GeoTIFF"
)
async def predict(
    body: PredictRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
    store: TempStore = Depends(get_store),
    analyses: AnalysisService = Depends(get_analyses),
) -> AnalysisResponse:
    path = store.get("upload", body.upload_id)
    if path is None:
        raise ApiProblem(404, "Upload not found or expired. Please upload the file again.")
    analyses.models.require()
    info = await run_in_threadpool(inspect_geotiff, path / "input.tif")
    validate_band_map(info, body.band_map, body.confirm_band_order)
    filename = read_json(path / "meta.json")["filename"]

    def work() -> str:
        raw = read_model_bands(path / "input.tif", body.band_map, info.nodata)
        warnings = [*info.warnings, *value_range_warnings(raw)]
        return analyses.run(
            raw,
            source="upload",
            filename=filename,
            extra={
                "band_map": body.band_map,
                "sensor": info.sensor,  # None when unidentified; never assumed to be Landsat 8
                "crs": info.crs,
                "nodata": info.nodata,
                "warnings": warnings,
            },
        )

    async with prediction_slot(request, settings):
        analysis_id = await run_in_threadpool(work)
    store.delete(path)  # do not retain the upload once analyzed
    return AnalysisResponse(**analyses.result(analyses.load(analysis_id), body.threshold))


@router.get("/analyses/{analysis_id}", response_model=AnalysisResponse)
def get_analysis(
    analysis_id: str,
    threshold: float | None = Query(None, gt=0.0, lt=1.0),
    analyses: AnalysisService = Depends(get_analyses),
) -> AnalysisResponse:
    return AnalysisResponse(**analyses.result(analyses.load(analysis_id), threshold))


@router.get("/analyses/{analysis_id}/images/{kind}", summary="Rendered PNG for an analysis")
async def get_image(
    analysis_id: str,
    kind: str,
    threshold: float | None = Query(None, gt=0.0, lt=1.0),
    analyses: AnalysisService = Depends(get_analyses),
) -> Response:
    data = analyses.load(analysis_id)
    png = await run_in_threadpool(analyses.render, data, kind, threshold)
    return Response(png, media_type="image/png", headers=IMAGE_HEADERS)
