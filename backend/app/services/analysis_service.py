"""Runs the real model on an image, stores the result temporarily, and answers threshold queries.

The sigmoid score map is stored quantized to 16 bits (resolution 1/65535), so changing the
threshold recomputes the mask and coverage exactly without re-running the network.
"""

from __future__ import annotations

import time
from collections import OrderedDict
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
from PIL import Image

from app.config import Settings
from app.services import image_service as imgs
from app.services.model_service import ModelService
from app.utils.errors import ApiProblem
from app.utils.file_manager import TempStore, read_json, write_json
from ml.inference import run_inference
from ml.metrics import cloud_coverage
from ml.visualize import rgb_composite

IMAGE_KINDS = ("rgb", "mask", "cloud_layer", "probability", "overlay", "ground_truth")
MODEL_NAME = "StratoSense U-Net (4-band)"


@dataclass
class AnalysisData:
    path: Path
    meta: dict
    prob_q: np.ndarray
    valid: np.ndarray
    rgb: np.ndarray


def quantize_threshold(threshold: float) -> int:
    return int(round(threshold * 65535))


class AnalysisService:
    def __init__(self, settings: Settings, models: ModelService, store: TempStore) -> None:
        self.settings, self.models, self.store = settings, models, store
        self._cache: OrderedDict[str, AnalysisData] = OrderedDict()

    # -- create ------------------------------------------------------------------------
    def run(
        self,
        raw: np.ndarray,
        *,
        source: str,
        filename: str,
        extra: dict | None = None,
        ground_truth_png: bytes | None = None,
    ) -> str:
        loaded = self.models.require()
        started = time.perf_counter()
        result = run_inference(loaded, raw, device=self.models.device, batch_size=2)
        prob_q = np.rint(result.probability * 65535.0).astype(np.uint16)
        rgb = rgb_composite(raw, result.valid)
        elapsed = time.perf_counter() - started

        analysis_id, path = self.store.create("analysis")
        np.save(path / "prob.npy", prob_q)
        np.save(path / "valid.npy", result.valid)
        np.save(path / "rgb.npy", rgb)
        if ground_truth_png:
            (path / "ground_truth.png").write_bytes(ground_truth_png)
        h, w = prob_q.shape
        meta = {
            "analysis_id": analysis_id,
            "source": source,
            "filename": filename,
            "width": w,
            "height": h,
            "model_name": MODEL_NAME,
            "model_version": loaded.model_version,
            "device": self.models.device,
            "default_threshold": loaded.threshold,
            "processing_time_seconds": round(elapsed, 3),
            "created_at": datetime.now(UTC).isoformat(timespec="seconds"),
            "has_ground_truth": ground_truth_png is not None,
            **(extra or {}),
        }
        write_json(path / "meta.json", meta)
        return analysis_id

    # -- read --------------------------------------------------------------------------
    def load(self, analysis_id: str) -> AnalysisData:
        path = self.store.get("analysis", analysis_id)
        if path is None:
            self._cache.pop(analysis_id, None)
            raise ApiProblem(
                404, "Analysis not found or expired. Results are kept only temporarily."
            )
        cached = self._cache.get(analysis_id)
        if cached:
            self._cache.move_to_end(analysis_id)
            return cached
        data = AnalysisData(
            path=path,
            meta=read_json(path / "meta.json"),
            prob_q=np.load(path / "prob.npy"),
            valid=np.load(path / "valid.npy"),
            rgb=np.load(path / "rgb.npy"),
        )
        self._cache[analysis_id] = data
        while len(self._cache) > 2:
            self._cache.popitem(last=False)
        return data

    def prediction(self, data: AnalysisData, threshold: float) -> np.ndarray:
        return (data.prob_q >= quantize_threshold(threshold)) & data.valid

    def result(self, data: AnalysisData, threshold: float | None) -> dict:
        thr = data.meta["default_threshold"] if threshold is None else threshold
        coverage = cloud_coverage(self.prediction(data, thr), data.valid)
        aid = data.meta["analysis_id"]
        urls = {k: f"/api/v1/analyses/{aid}/images/{k}" for k in IMAGE_KINDS if k != "ground_truth"}
        if data.meta["has_ground_truth"]:
            urls["ground_truth"] = f"/api/v1/analyses/{aid}/images/ground_truth"
        return {
            **data.meta,
            "threshold": thr,
            "coverage": coverage,
            "image_urls": urls,
            "expires_at": datetime.fromtimestamp(self.store.expires_at(data.path), UTC).isoformat(
                timespec="seconds"
            ),
            "disclaimer": "Cloud coverage values are model predictions, not ground truth.",
        }

    def render(self, data: AnalysisData, kind: str, threshold: float | None) -> bytes:
        if kind not in IMAGE_KINDS:
            raise ApiProblem(404, "Unknown image type.")
        thr = data.meta["default_threshold"] if threshold is None else threshold
        if kind == "rgb":
            return imgs.to_png(Image.fromarray(data.rgb, "RGB"))
        if kind == "ground_truth":
            gt = data.path / "ground_truth.png"
            if not gt.is_file():
                raise ApiProblem(404, "This analysis has no reference mask.")
            return gt.read_bytes()
        if kind == "probability":
            return imgs.probability_png(data.prob_q, data.valid)
        pred = self.prediction(data, thr)
        if kind == "mask":
            return imgs.mask_png(pred, data.valid)
        if kind == "cloud_layer":
            return imgs.cloud_layer_png(pred, data.valid)
        return imgs.overlay_png(data.rgb, pred, data.valid)
