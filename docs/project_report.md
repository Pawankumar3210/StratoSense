# StratoSense: Deep-Learning Cloud Segmentation for Landsat 8 Imagery — Project Report (draft)

> **How to use this draft.** Everything describing the design and implementation reflects the code in this repository. Items marked
> **[TO COMPLETE]** need measurements from your real training run and evaluation, or your team's own details. Do not fill them with
> estimates; copy numbers from `artifacts/metrics/` only. Verify every citation against the original source before submission.

## 1. Abstract
StratoSense is a full-stack application that detects clouds in four-band (red, green, blue, near-infrared) Landsat 8 imagery. A U-Net
implemented in PyTorch is trained on the 38-Cloud dataset and evaluated on its 20 official test scenes using complete-scene
reconstruction. A FastAPI service performs tiled CPU inference, computes cloud coverage over valid pixels and produces exports, and a
React interface presents interactive results. **[TO COMPLETE: one-sentence headline result, e.g. scene-averaged IoU/Dice on the test scenes, taken from `metrics.json`.]**

## 2. Introduction
Satellite imagery supports agriculture, environmental monitoring and Earth-science research, but clouds obscure the surface. Identifying
cloud pixels manually over large scenes is slow, so automatic pixel-level cloud masks are widely needed.

## 3. Problem statement
Given a multispectral Landsat 8 image, label every pixel as cloud or clear and report the fraction of valid pixels covered by cloud, with
results that are interpretable, reproducible and downloadable.

## 4. Objectives
1. Build a correct four-band data pipeline for 38-Cloud. 2. Train a U-Net and evaluate it rigorously on held-out scenes.
3. Serve real inference through a documented API handling GeoTIFF input safely. 4. Provide an interface for inspection, comparison and export.
5. Document limitations honestly.

## 5. Motivation
Cloud masks are a prerequisite step for many remote-sensing analyses. A transparent, well-evaluated and easy-to-inspect tool is useful for
learning and for prototyping workflows.

## 6. Existing systems
Rule-based and object-based approaches such as Fmask (Zhu and Woodcock, 2012, *Remote Sensing of Environment* 118, 83–94) apply spectral
and thermal tests and are widely used. Learning-based methods, including fully convolutional networks and Cloud-Net (Mohajerani and
Saeedi, IGARSS 2019), have been proposed for Landsat 8. **[TO COMPLETE: add and verify further related work your team has actually read.]**

## 7. Limitations of existing methods
Rule-based methods use hand-tuned thresholds that can struggle with thin cloud, bright surfaces and varying conditions; many
published tools are not packaged for easy interactive inspection. **[Support these statements with sources you have verified.]**

## 8. Proposed system
A trained U-Net producing per-pixel cloud scores, thresholded on a validation-selected value, wrapped by a service that validates inputs,
tiles large images, reports coverage on valid pixels, and exposes mask, probability map, report and comparison exports through a web interface.

## 9. Literature review
Core references: Ronneberger, Fischer and Brox, "U-Net: Convolutional Networks for Biomedical Image Segmentation" (2015, arXiv:1505.04597);
Mohajerani and Saeedi, "Cloud-Net" (IGARSS 2019, doi:10.1109/IGARSS.2019.8898776); Mohajerani, Krammer and Saeedi (MMSP 2018,
doi:10.1109/MMSP.2018.8547095); Milletari, Navab and Ahmadi, "V-Net" (2016) for Dice loss. **[TO COMPLETE.]**

## 10. Dataset description
38-Cloud: 38 Landsat 8 scenes cut into 384 × 384 patches (8,400 training, 9,201 test), four bands, manual pixel-level cloud masks with thin
cloud and haze labelled as cloud, Apache 2.0. Test labels are complete-scene masks. See `docs/dataset.md`.
**[TO COMPLETE: counts and findings from the exploration notebook: patches found, nonempty patches, class balance, padding check.]**

## 11. Data preprocessing
Name-based band matching, fixed band order, 16-bit scaling, training-only mean/std normalization, nodata mask (all bands zero), flip/rotation
augmentation. See `docs/methodology.md`. **[TO COMPLETE: the actual mean/std values from `artifacts/normalization.json`.]**

## 12. U-Net architecture
Four encoder blocks (32–256), a 512-filter bottleneck, a decoder with skip connections, 1×1 logit head; about 7.76 M parameters.

## 13. Training methodology
Scene-level train/validation split, AdamW, plateau LR schedule, early stopping on validation IoU, mixed precision, seeded.
**[TO COMPLETE: epochs run, batch size, learning-rate trajectory, hardware, training time from `training_history.json`.]**

## 14. Loss functions
0.5 × BCE + 0.5 × Dice, restricted to valid pixels; rationale in `docs/methodology.md`.

## 15. Evaluation metrics
IoU, Dice, precision, recall, pixel accuracy from confusion counts, per scene then averaged; official (all-pixel) and valid-pixel protocols.

## 16. Experimental results
**[TO COMPLETE]** Insert, from `metrics.json` / `metrics.csv` / `scene_evaluation_results.csv`: scene-averaged metrics for both protocols, the
per-scene table, `confusion_matrix.png`, `training_loss.png`, `validation_loss.png`, `prediction_comparisons.png`, the validation-selected
threshold, and (if run) the RGB vs RGB+NIR comparison from `rgb_vs_rgbnir.json`. Report only what the files contain.

## 17. System architecture
See `docs/architecture.md`: shared `ml/` package, FastAPI service (model service, analysis store, rendering, exports), React frontend,
deployment on Vercel and Render with a versioned, checksum-verified model artifact.

## 18. Application implementation
Backend: GeoTIFF inspection and band confirmation, concurrency guard, temporary self-cleaning storage, threshold recompute from stored
16-bit scores, five exports. Frontend: analysis workspace, comparison slider with zoom/pan and an animated reveal of the real mask,
coverage analytics, session history, sample gallery, performance dashboard, methodology pages, a 3D Earth illustration, dark/light themes.
Testing: automated suites for the ML package, API and frontend (counts in the README), and an end-to-end browser run during development.

## 19. Results and discussion
**[TO COMPLETE]** Interpret your measured results: where the model succeeds and fails (inspect `prediction_comparisons.png`), the effect of
the threshold, scene-to-scene variation, and what the RGB-vs-NIR experiment actually showed.

## 20. Limitations
See `docs/methodology.md`. Additionally: evaluated only on 38-Cloud; the hosted instance limits image size; coverage values are model
predictions; deployment tested only as described in `docs/deployment.md`.

## 21. Future enhancements
Cloud-shadow class; additional datasets and sensors; confidence calibration; georeferenced outputs and map overlays; GPU inference;
alternative architectures; batch processing.

## 22. Conclusion
**[TO COMPLETE after results.]**

## 23. References
Listed in sections 6 and 9 and in `docs/dataset.md`. **[Verify each against the original publication.]**
