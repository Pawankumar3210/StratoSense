# Presentation outline (15 slides)

1. **Title** — StratoSense: Satellite Cloud Intelligence, Pixel by Pixel. Team, guide, institution.
2. **Introduction** — Why clouds matter in Earth observation; what Landsat 8 provides.
3. **Problem statement** — Label every pixel cloud/clear; report coverage over valid pixels.
4. **Objectives** — Correct data pipeline; trained U-Net; rigorous evaluation; usable web app.
5. **Existing-system limitations** — Rule-based thresholds and tooling gaps (cite only verified sources).
6. **Proposed solution** — Pipeline diagram: input → preprocessing → U-Net → threshold → coverage → exports.
7. **Dataset** — 38-Cloud facts, four bands, nodata margin, thin cloud counts as cloud, scene-level labels for test.
8. **U-Net architecture** — Encoder/bottleneck/decoder with skip connections (use the schematic from the Methodology page).
9. **Preprocessing and training** — Name-based matching, training-only normalization, scene-level split, BCE + Dice, early stopping, threshold on validation.
10. **Evaluation metrics** — IoU, Dice, precision, recall, accuracy; scene reconstruction protocol; two protocols.
11. **Experimental results** — *[from your `metrics.json`]* table, per-scene IoU, confusion matrix, example predictions, RGB vs RGB+NIR if run.
12. **Live demonstration** — Open the hosted app (wake the server first): sample → reveal → threshold slider → exports; then upload a GeoTIFF with band verification.
13. **Limitations** — Landsat 8 only, shadows/bright surfaces, uncalibrated scores, CPU size limits, evaluated on one dataset.
14. **Future scope** — Shadows, more sensors, calibration, georeferenced overlays, GPU serving.
15. **Conclusion** — What was built, what was measured, what was learned.

**Demo plan.** Keep a local copy running as fallback; have one sample and one prepared GeoTIFF ready; know the fallback if the host is asleep (about a minute to wake on a free plan).
