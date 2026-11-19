"""Rendering of analysis results to PNG. All pixels come from the real prediction arrays."""

from __future__ import annotations

import io

import numpy as np
from PIL import Image, ImageDraw

CLOUD_RGB = (87, 216, 242)  # Ice Cyan
EDGE_RGB = (242, 247, 251)  # Cloud White


def to_png(image: Image.Image) -> bytes:
    buf = io.BytesIO()
    image.save(buf, format="PNG", compress_level=3)
    return buf.getvalue()


def edges(mask: np.ndarray) -> np.ndarray:
    """Boundary pixels of a boolean mask (cloud pixels with a non-cloud 4-neighbour)."""
    padded = np.pad(mask, 1, constant_values=False)
    inner = (
        padded[1:-1, 1:-1]
        & padded[:-2, 1:-1]
        & padded[2:, 1:-1]
        & padded[1:-1, :-2]
        & padded[1:-1, 2:]
    )
    return mask & ~inner


def mask_png(pred: np.ndarray, valid: np.ndarray) -> bytes:
    """Export convention: white = predicted cloud, black = predicted clear, transparent = nodata."""
    out = np.zeros((*pred.shape, 4), dtype=np.uint8)
    out[..., 3] = 255
    out[pred & valid, :3] = 255
    out[~valid] = 0
    return to_png(Image.fromarray(out, "RGBA"))


def cloud_layer_png(pred: np.ndarray, valid: np.ndarray) -> bytes:
    """Transparent overlay layer for the viewer: cyan cloud pixels with brighter boundaries."""
    cloud = pred & valid
    out = np.zeros((*pred.shape, 4), dtype=np.uint8)
    out[cloud] = (*CLOUD_RGB, 210)
    out[edges(cloud)] = (*EDGE_RGB, 255)
    return to_png(Image.fromarray(out, "RGBA"))


def probability_png(prob_q: np.ndarray, valid: np.ndarray) -> bytes:
    """8-bit grayscale of the sigmoid cloud score (0-255); nodata = 0. Not calibrated."""
    gray = np.rint(prob_q.astype(np.float32) / 65535.0 * 255.0).astype(np.uint8)
    gray[~valid] = 0
    return to_png(Image.fromarray(gray, "L"))


def overlay_array(
    rgb: np.ndarray, pred: np.ndarray, valid: np.ndarray, alpha: float = 0.45
) -> np.ndarray:
    cloud = pred & valid
    out = rgb.astype(np.float32)
    tint = np.array(CLOUD_RGB, dtype=np.float32)
    out[cloud] = out[cloud] * (1 - alpha) + tint * alpha
    out[edges(cloud)] = EDGE_RGB
    return out.astype(np.uint8)


def overlay_png(rgb: np.ndarray, pred: np.ndarray, valid: np.ndarray) -> bytes:
    return to_png(Image.fromarray(overlay_array(rgb, pred, valid), "RGB"))


def comparison_png(rgb: np.ndarray, pred: np.ndarray, valid: np.ndarray) -> bytes:
    """Original | segmentation | overlay side by side at native resolution (no resampling)."""
    h, w = pred.shape
    seg = np.zeros((h, w, 3), dtype=np.uint8)
    seg[pred & valid] = 255
    seg[~valid] = (60, 60, 60)  # nodata shown mid-grey in this visual export
    panels = [rgb, seg, overlay_array(rgb, pred, valid)]
    header = 28
    canvas = Image.new("RGB", (w * 3 + 8, h + header), (7, 19, 33))
    draw = ImageDraw.Draw(canvas)
    for i, (panel, label) in enumerate(
        zip(panels, ("Original RGB", "Predicted cloud mask", "Cloud overlay"), strict=True)
    ):
        canvas.paste(Image.fromarray(panel, "RGB"), (i * (w + 4), header))
        draw.text((i * (w + 4) + 6, 8), label, fill=(242, 247, 251))
    return to_png(canvas)


def preview_png(data: np.ndarray) -> bytes:
    """Display-only preview of 1 (gray) or 3 (RGB) bands: per-band 2-98% stretch, nodata black."""
    valid = np.any(data != 0, axis=0)
    out = np.zeros((*data.shape[1:], data.shape[0]), dtype=np.uint8)
    if valid.any():
        for i in range(data.shape[0]):
            band = data[i].astype(np.float32)
            lo, hi = np.percentile(band[valid], [2, 98])
            scaled = np.zeros_like(band) if hi <= lo else np.clip((band - lo) / (hi - lo), 0, 1)
            out[..., i] = np.rint(scaled * 255).astype(np.uint8)
        out[~valid] = 0
    if data.shape[0] == 1:
        return to_png(Image.fromarray(out[..., 0], "L"))
    return to_png(Image.fromarray(out, "RGB"))
