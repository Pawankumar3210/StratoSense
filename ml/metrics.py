"""Segmentation metrics from confusion counts (cloud = positive class).

Conventions for undefined values (documented so results are interpretable):
* IoU and Dice are 1.0 when prediction and reference are both empty (TP+FP+FN == 0).
* Precision is NaN when nothing was predicted; recall is NaN when the reference has no cloud;
  pixel accuracy is NaN when there are no valid pixels. NaNs are skipped by ``nanmean`` when
  averaging scenes, and the number of scenes that contributed is reported alongside.
Only valid pixels are counted when a validity mask is supplied.
"""

from __future__ import annotations

import math
from collections.abc import Iterable
from dataclasses import asdict, dataclass

import numpy as np

NAN = float("nan")


@dataclass(frozen=True)
class Confusion:
    tp: int = 0
    fp: int = 0
    fn: int = 0
    tn: int = 0

    def __add__(self, other: Confusion) -> Confusion:
        return Confusion(
            self.tp + other.tp, self.fp + other.fp, self.fn + other.fn, self.tn + other.tn
        )

    @property
    def total(self) -> int:
        return self.tp + self.fp + self.fn + self.tn


def confusion_counts(
    pred: np.ndarray, target: np.ndarray, valid: np.ndarray | None = None
) -> Confusion:
    """Count TP/FP/FN/TN for boolean-like arrays, restricted to ``valid`` pixels."""
    pred, target = pred.astype(bool), target.astype(bool)
    if pred.shape != target.shape:
        raise ValueError(f"Shape mismatch: pred {pred.shape} vs target {target.shape}")
    if valid is not None:
        if valid.shape != pred.shape:
            raise ValueError(f"Validity mask shape {valid.shape} != {pred.shape}")
        valid = valid.astype(bool)
        pred, target = pred & valid, target & valid
        tn = int((~pred & ~target & valid).sum())
    else:
        tn = int((~pred & ~target).sum())
    return Confusion(
        tp=int((pred & target).sum()),
        fp=int((pred & ~target).sum()),
        fn=int((~pred & target).sum()),
        tn=tn,
    )


def _div(num: float, den: float) -> float:
    return num / den if den > 0 else NAN


def iou(c: Confusion) -> float:
    den = c.tp + c.fp + c.fn
    return 1.0 if den == 0 else c.tp / den


def dice(c: Confusion) -> float:
    den = 2 * c.tp + c.fp + c.fn
    return 1.0 if den == 0 else 2 * c.tp / den


def precision(c: Confusion) -> float:
    return _div(c.tp, c.tp + c.fp)


def recall(c: Confusion) -> float:
    return _div(c.tp, c.tp + c.fn)


def pixel_accuracy(c: Confusion) -> float:
    return _div(c.tp + c.tn, c.total)


def all_metrics(c: Confusion) -> dict[str, float]:
    return {
        "iou": iou(c),
        "dice": dice(c),
        "precision": precision(c),
        "recall": recall(c),
        "pixel_accuracy": pixel_accuracy(c),
    }


def nanmean_with_count(values: Iterable[float]) -> tuple[float, int]:
    arr = np.asarray(list(values), dtype=np.float64)
    finite = arr[~np.isnan(arr)]
    return (float(finite.mean()) if finite.size else NAN, int(finite.size))


def confusion_dict(c: Confusion) -> dict[str, int]:
    return asdict(c)


def cloud_coverage(pred: np.ndarray, valid: np.ndarray | None = None) -> dict[str, float | int]:
    """Cloud coverage (%) = predicted cloud pixels / valid pixels * 100 (nodata excluded)."""
    pred = pred.astype(bool)
    valid_mask = np.ones_like(pred, dtype=bool) if valid is None else valid.astype(bool)
    valid_pixels = int(valid_mask.sum())
    if valid_pixels == 0:
        raise ValueError("Image has no valid pixels; cloud coverage is undefined.")
    cloud_pixels = int((pred & valid_mask).sum())
    cloud_pct = 100.0 * cloud_pixels / valid_pixels
    return {
        "valid_pixels": valid_pixels,
        "cloud_pixels": cloud_pixels,
        "cloud_percent": cloud_pct,
        "clear_percent": 100.0 - cloud_pct,
    }


def json_safe(value):
    """Convert NaN to None recursively so metrics serialize as valid JSON."""
    if isinstance(value, float) and math.isnan(value):
        return None
    if isinstance(value, dict):
        return {k: json_safe(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [json_safe(v) for v in value]
    return value
