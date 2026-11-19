"""Serves genuine saved evaluation artifacts. Nothing here is computed or invented."""

from __future__ import annotations

import json
from pathlib import Path

from app.config import Settings

FIGURES = (
    "training_loss.png",
    "validation_loss.png",
    "confusion_matrix.png",
    "prediction_comparisons.png",
    "validation_examples.png",
)


class PerformanceService:
    def __init__(self, settings: Settings) -> None:
        self.dir: Path = settings.resolved_metrics_dir

    def _json(self, name: str):
        path = self.dir / name
        return json.loads(path.read_text()) if path.is_file() else None

    def summary(self) -> dict:
        metrics = self._json("metrics.json")
        if metrics is None:
            return {
                "available": False,
                "reason": "No evaluation results have been published. The model has not been evaluated yet.",
                "metrics": None,
                "history": None,
                "rgb_comparison": None,
                "figures": [],
            }
        return {
            "available": True,
            "reason": None,
            "metrics": metrics,
            "history": self._json("training_history.json"),
            "rgb_comparison": self._json("rgb_vs_rgbnir.json"),
            "figures": [
                {"name": f, "url": f"/api/v1/performance/figures/{f}"}
                for f in FIGURES
                if (self.dir / f).is_file()
            ],
        }

    def figure_path(self, name: str) -> Path | None:
        if name not in FIGURES:
            return None
        path = self.dir / name
        return path if path.is_file() else None
