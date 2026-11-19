"""Checkpoint save/load. The backend loads exactly what training saved: weights plus the
band order, input size, normalization statistics, threshold, version and dataset provenance."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import torch

from ml.config import BAND_ORDER, PATCH_SIZE
from ml.model import UNet, build_model
from ml.preprocessing import NormalizationStats

CHECKPOINT_FORMAT = 1
REQUIRED_KEYS = (
    "format_version",
    "model_state",
    "architecture",
    "input_bands",
    "input_size",
    "normalization",
    "training_config",
    "best_val_score",
    "threshold",
    "model_version",
    "dataset",
)


class CheckpointError(RuntimeError):
    pass


@dataclass
class LoadedModel:
    model: UNet
    stats: NormalizationStats
    input_bands: tuple[str, ...]
    input_size: int
    threshold: float
    model_version: str
    best_val_score: float | None
    training_config: dict[str, Any]
    dataset: dict[str, Any]
    extra: dict[str, Any] = field(default_factory=dict)

    @property
    def is_four_band(self) -> bool:
        return self.input_bands == BAND_ORDER

    def info(self) -> dict[str, Any]:
        return {
            "architecture": self.model.architecture_config(),
            "input_bands": list(self.input_bands),
            "input_size": self.input_size,
            "threshold": self.threshold,
            "model_version": self.model_version,
            "best_val_score": self.best_val_score,
            "training_config": self.training_config,
            "dataset": self.dataset,
            "normalization": self.stats.to_dict(),
        }


def save_checkpoint(
    path: str | Path,
    model: UNet,
    *,
    stats: NormalizationStats,
    training_config: dict[str, Any],
    best_val_score: float | None,
    threshold: float,
    model_version: str,
    dataset: dict[str, Any],
    input_bands: tuple[str, ...] = BAND_ORDER,
    extra: dict[str, Any] | None = None,
) -> None:
    if not 0.0 < threshold < 1.0:
        raise CheckpointError(f"threshold must be in (0, 1), got {threshold}")
    if model.in_channels != len(input_bands):
        raise CheckpointError("Model in_channels does not match the number of input bands.")
    payload = {
        "format_version": CHECKPOINT_FORMAT,
        "model_state": {k: v.detach().cpu() for k, v in model.state_dict().items()},
        "architecture": model.architecture_config(),
        "input_bands": list(input_bands),
        "input_size": PATCH_SIZE,
        "normalization": stats.to_dict(),
        "training_config": training_config,
        "best_val_score": best_val_score,
        "threshold": float(threshold),
        "model_version": model_version,
        "dataset": dataset,
        "extra": extra or {},
    }
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    torch.save(payload, path)


def load_checkpoint(path: str | Path, device: str | torch.device = "cpu") -> LoadedModel:
    path = Path(path)
    if not path.is_file():
        raise CheckpointError(f"Checkpoint not found: {path}")
    try:
        payload = torch.load(path, map_location=device, weights_only=True)
    except Exception as exc:
        raise CheckpointError(f"Could not read checkpoint {path.name}: {exc}") from exc
    if not isinstance(payload, dict):
        raise CheckpointError("Checkpoint has an unexpected structure.")
    missing = [k for k in REQUIRED_KEYS if k not in payload]
    if missing:
        raise CheckpointError(f"Checkpoint is missing required keys: {missing}")
    if payload["format_version"] != CHECKPOINT_FORMAT:
        raise CheckpointError(f"Unsupported checkpoint format {payload['format_version']}.")
    bands = tuple(payload["input_bands"])
    if any(b not in BAND_ORDER for b in bands) or list(bands) != [
        b for b in BAND_ORDER if b in bands
    ]:
        raise CheckpointError(f"Invalid input band order in checkpoint: {bands}")
    model = build_model(payload["architecture"])
    if model.in_channels != len(bands):
        raise CheckpointError("Architecture input channels do not match input_bands.")
    try:
        model.load_state_dict(payload["model_state"])
    except RuntimeError as exc:
        raise CheckpointError(f"Weights do not match the architecture: {exc}") from exc
    model.to(device).eval()
    return LoadedModel(
        model=model,
        stats=NormalizationStats.from_dict(payload["normalization"]),
        input_bands=bands,
        input_size=int(payload["input_size"]),
        threshold=float(payload["threshold"]),
        model_version=str(payload["model_version"]),
        best_val_score=payload["best_val_score"],
        training_config=payload["training_config"],
        dataset=payload["dataset"],
        extra=payload.get("extra", {}),
    )


def sha256_file(path: str | Path, chunk: int = 1 << 20) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        while block := handle.read(chunk):
            digest.update(block)
    return digest.hexdigest()
