# Model card — StratoSense U-Net

## Overview

| Field | Value |
|---|---|
| Task | Binary cloud segmentation for four-band Landsat 8 patches |
| Architecture | U-Net encoder–decoder, 16/32/64/128 filters, 256-filter bottleneck, 1×1 logit head |
| Parameters | 1,942,721 (7.8 MB, float32) |
| Input | 4 × 384 × 384 (red, green, blue, NIR), scaled to [0, 1] and normalized |
| Output | One cloud logit per pixel; sigmoid probability; default threshold 0.40 |
| Training data | 38-Cloud training scenes (14 scenes, 1,000 sampled nonempty patches) |
| Validation data | 38-Cloud held-out scenes (4 scenes, 400 patches) |
| Test data | 20 official 38-Cloud test scenes, never used for training or threshold selection |
| License | Apache-2.0 (code and dataset); see `LICENSE` and `docs/dataset.md` |
| Artifact | `artifacts/checkpoints/stratosense_unet.pth` (not committed) |
| Version | 1.0.0 |
| SHA-256 | `007c153818a4f444d37f827203afd9cc392b2d3e6fc9476f829d009d3b1c3531` |

## Training summary

- Loss: 0.5 × BCE + 0.5 × Dice over valid (non-nodata) pixels.
- Optimizer: AdamW, learning rate 1e-3, weight decay 1e-4; ReduceLROnPlateau on validation loss.
- Batch size 4, fp32, CPU (8 cores); 7 epochs run, early stopping patience 2.
- Best epoch 5: validation IoU 0.8226. Validation threshold sweep selected 0.40 (IoU 0.8249).
- Training time 4,931 s. Full history: `artifacts/metrics/training_history.json`.

## Intended use

Cloud screening and coverage estimation for Landsat 8 L1TP imagery with the same four bands and
preprocessing. The API accepts a four-band GeoTIFF, confirms band order, and excludes nodata pixels
from coverage. Predictions are decision support, not a substitute for validated atmospheric or
science-grade cloud masks.

## Limitations

- Trained and evaluated on 38-Cloud only; other sensors, seasons, surfaces and label conventions may differ.
- No cloud-shadow class; thin cloud and haze follow the 38-Cloud convention and are labelled cloud.
- The CPU-scaled model is smaller than the full-width configuration; accuracy is measured on the
  official test scenes (see `artifacts/metrics/metrics.json`).
- Test results at threshold 0.40: valid-pixel scene-averaged IoU 0.6959 / Dice 0.7952; pooled IoU
  0.7865. The literal all-pixel protocol is lower (scene-averaged IoU 0.3132) because it scores
  zero-filled nodata margins; the service excludes nodata.
- Weakest scene is nearly clear with very small cloud area (IoU 0.0572); bright snow can produce
  false positives and thin cloud can be under-segmented.
- Thresholds are global; per-scene calibration is not modelled.
- Large uploads are tiled and bounded by the service's pixel limit.
