"""Demonstration samples: real 38-Cloud patches prepared by ``ml/prepare_samples.py``."""

from __future__ import annotations

import json
import re
from pathlib import Path

import numpy as np
import rasterio

from app.config import Settings
from app.utils.errors import ApiProblem
from ml.config import BAND_ORDER

_SAMPLE_ID = re.compile(r"^[a-z0-9_-]{1,64}$")
ASSETS = {"preview": "preview", "ground_truth": "ground_truth"}


class SampleService:
    def __init__(self, settings: Settings) -> None:
        self.dir = settings.resolved_samples_dir
        self._manifest: dict | None = None

    def manifest(self) -> dict:
        if self._manifest is None:
            path = self.dir / "manifest.json"
            self._manifest = json.loads(path.read_text()) if path.is_file() else {"samples": []}
        return self._manifest

    def list(self) -> list[dict]:
        out = []
        for s in self.manifest().get("samples", []):
            out.append(
                {
                    **{k: v for k, v in s.items() if k != "files"},
                    "preview_url": f"/api/v1/samples/{s['id']}/preview",
                    "ground_truth_url": f"/api/v1/samples/{s['id']}/ground_truth"
                    if s["files"].get("ground_truth")
                    else None,
                }
            )
        return out

    def _entry(self, sample_id: str) -> dict:
        if _SAMPLE_ID.match(sample_id):
            for s in self.manifest().get("samples", []):
                if s["id"] == sample_id:
                    return s
        raise ApiProblem(404, "Sample not found.")

    def asset_path(self, sample_id: str, asset: str) -> Path:
        if asset not in ASSETS:
            raise ApiProblem(404, "Unknown sample asset.")
        name = self._entry(sample_id)["files"].get(asset)
        path = (self.dir / name) if name else None
        if path is None or not path.is_file() or path.parent != self.dir:
            raise ApiProblem(404, "Sample asset not available.")
        return path

    def read(self, sample_id: str) -> tuple[np.ndarray, dict, bytes | None]:
        """Return ``(raw (4,H,W) uint16, manifest entry, ground-truth PNG bytes or None)``."""
        entry = self._entry(sample_id)
        tif = self.dir / entry["files"]["tif"]
        if not tif.is_file() or tif.parent != self.dir:
            raise ApiProblem(404, "Sample data file is missing on the server.")
        with rasterio.open(tif) as src:
            raw = src.read([1, 2, 3, 4])
        gt_name = entry["files"].get("ground_truth")
        gt = (
            (self.dir / gt_name).read_bytes()
            if gt_name and (self.dir / gt_name).is_file()
            else None
        )
        assert tuple(entry["bands"]) == BAND_ORDER
        return raw, entry, gt
