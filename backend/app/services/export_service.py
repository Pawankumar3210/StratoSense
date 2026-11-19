"""Builds the four downloadable exports from a stored analysis."""

from __future__ import annotations

import csv
import io
import json

from app.services import image_service as imgs
from app.services.analysis_service import AnalysisData, AnalysisService
from app.utils.errors import ApiProblem

EXPORT_TYPES = {
    "mask": ("image/png", "png"),
    "probability": ("image/png", "png"),
    "comparison": ("image/png", "png"),
    "report_json": ("application/json", "json"),
    "report_csv": ("text/csv", "csv"),
}


def report_dict(service: AnalysisService, data: AnalysisData, threshold: float | None) -> dict:
    r = service.result(data, threshold)
    cov = r["coverage"]
    return {
        "analysis_id": r["analysis_id"],
        "input_filename": r["filename"],
        "input_width": r["width"],
        "input_height": r["height"],
        "cloud_coverage_percent": round(cov["cloud_percent"], 4),
        "clear_coverage_percent": round(cov["clear_percent"], 4),
        "valid_pixels": cov["valid_pixels"],
        "cloud_pixels": cov["cloud_pixels"],
        "threshold": r["threshold"],
        "model_name": r["model_name"],
        "model_version": r["model_version"],
        "processing_time_seconds": r["processing_time_seconds"],
        "input_sensor": r.get("sensor") or "unknown",
        "input_crs": r.get("crs"),
        "band_map_red_green_blue_nir": r.get("band_map"),
        "input_source": r["source"],
        "created_at": r["created_at"],
        "notes": (
            "Values are model predictions, not ground truth. Nodata pixels are excluded from "
            "coverage. Probability maps are sigmoid scores quantized to 8 bits and are not "
            "statistically calibrated."
        ),
    }


def build_export(
    service: AnalysisService, data: AnalysisData, export_type: str, threshold: float | None
):
    """Return ``(bytes, media_type, filename)``."""
    if export_type not in EXPORT_TYPES:
        raise ApiProblem(404, f"Unknown export type. Available: {', '.join(EXPORT_TYPES)}.")
    media, ext = EXPORT_TYPES[export_type]
    stem = f"stratosense_{data.meta['analysis_id'][:8]}_{export_type}"
    thr = data.meta["default_threshold"] if threshold is None else threshold
    if export_type == "mask":
        body = imgs.mask_png(service.prediction(data, thr), data.valid)
    elif export_type == "probability":
        body = imgs.probability_png(data.prob_q, data.valid)
    elif export_type == "comparison":
        body = imgs.comparison_png(data.rgb, service.prediction(data, thr), data.valid)
    elif export_type == "report_json":
        body = (json.dumps(report_dict(service, data, thr), indent=2) + "\n").encode()
    else:
        report = report_dict(service, data, thr)
        report["band_map_red_green_blue_nir"] = " ".join(
            map(str, report["band_map_red_green_blue_nir"] or [])
        )
        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=list(report))
        writer.writeheader()
        writer.writerow(report)
        body = buf.getvalue().encode()
    return body, media, f"{stem}.{ext}"
