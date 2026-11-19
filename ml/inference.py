"""Sliding-window inference for scenes larger than the 384x384 training patch.

Overlapping tiles are blended with a triangular weight window (centre weighted most), and the
weighted probabilities are normalized by the accumulated weights. Images smaller than one tile
are zero-padded (neutral after normalization) and the padding is removed from the result.
For a pixelwise model the tiled result equals whole-image inference exactly (see tests).
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
import torch

from ml.checkpoint import LoadedModel
from ml.config import PATCH_SIZE
from ml.preprocessing import normalize, select_bands


def tile_starts(length: int, tile: int, stride: int) -> list[int]:
    """Start offsets so that tiles of size ``tile`` cover ``[0, length)`` with the last tile
    flush against the end (no partial tiles). Requires ``length >= tile``."""
    if length < tile:
        raise ValueError("length must be >= tile (pad first)")
    starts = list(range(0, length - tile + 1, stride))
    if starts[-1] != length - tile:
        starts.append(length - tile)
    return starts


def blend_window(tile: int) -> np.ndarray:
    """Strictly positive triangular 2-D weights (1 at the edges rising towards the centre)."""
    ramp = np.minimum(np.arange(1, tile + 1), np.arange(tile, 0, -1)).astype(np.float32)
    return np.outer(ramp, ramp)


@torch.inference_mode()
def predict_probabilities(
    model: torch.nn.Module,
    x: np.ndarray,
    *,
    tile: int = PATCH_SIZE,
    overlap: int = PATCH_SIZE // 4,
    batch_size: int = 4,
    device: str | torch.device = "cpu",
    progress: Callable[[int, int], None] | None = None,
) -> np.ndarray:
    """Cloud probabilities ``(H, W)`` float32 for a normalized ``(C, H, W)`` array."""
    if x.ndim != 3:
        raise ValueError(f"Expected (C, H, W), got {x.shape}")
    if not 0 <= overlap < tile:
        raise ValueError("overlap must satisfy 0 <= overlap < tile")
    model = model.to(device).eval()
    c, h, w = x.shape
    ph, pw = max(h, tile), max(w, tile)
    padded = np.zeros((c, ph, pw), dtype=np.float32)
    padded[:, :h, :w] = x

    stride = tile - overlap
    coords = [
        (r, col) for r in tile_starts(ph, tile, stride) for col in tile_starts(pw, tile, stride)
    ]
    weights = blend_window(tile)
    acc = np.zeros((ph, pw), dtype=np.float32)
    norm = np.zeros((ph, pw), dtype=np.float32)

    for i in range(0, len(coords), batch_size):
        chunk = coords[i : i + batch_size]
        batch = np.stack([padded[:, r : r + tile, col : col + tile] for r, col in chunk])
        probs = torch.sigmoid(model(torch.from_numpy(batch).to(device))).float().cpu().numpy()[:, 0]
        for (r, col), p in zip(chunk, probs, strict=True):
            acc[r : r + tile, col : col + tile] += p * weights
            norm[r : r + tile, col : col + tile] += weights
        if progress:
            progress(min(i + batch_size, len(coords)), len(coords))
    return (acc / norm)[:h, :w]


def binarize(prob: np.ndarray, threshold: float, valid: np.ndarray | None = None) -> np.ndarray:
    """Predicted-cloud mask: probability >= threshold, restricted to valid pixels."""
    mask = prob >= threshold
    return mask & valid if valid is not None else mask


@dataclass
class InferenceResult:
    probability: np.ndarray  # (H, W) float32; 0 on invalid pixels
    valid: np.ndarray  # (H, W) bool


def run_inference(
    loaded: LoadedModel,
    raw: np.ndarray,
    *,
    device: str | torch.device = "cpu",
    batch_size: int = 4,
    overlap: int | None = None,
    progress: Callable[[int, int], None] | None = None,
) -> InferenceResult:
    """Full pipeline for a raw ``(4, H, W)`` uint16 array: normalize with the checkpoint's own
    training statistics, tile, predict, and zero the probability of nodata pixels."""
    x, valid = normalize(raw, loaded.stats)
    x = select_bands(x, loaded.input_bands)
    prob = predict_probabilities(
        loaded.model,
        x,
        tile=loaded.input_size,
        overlap=loaded.input_size // 4 if overlap is None else overlap,
        batch_size=batch_size,
        device=device,
        progress=progress,
    )
    prob[~valid] = 0.0
    return InferenceResult(probability=prob, valid=valid)
