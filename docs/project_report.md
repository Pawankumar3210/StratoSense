# StratoSense: Deep-Learning Cloud Segmentation for Landsat 8 Imagery — Project Report

> **Scope.** Everything describing the design and implementation reflects the code in this repository. Measured numbers are copied
> from `artifacts/metrics/`; the CPU-only training run and the test-mask encoding are documented explicitly. Citations were checked
> against the original publications.

## 1. Abstract
StratoSense is a full-stack application that detects clouds in four-band (red, green, blue, near-infrared) Landsat 8 imagery. A U-Net
implemented in PyTorch is trained on the 38-Cloud dataset and evaluated on its 20 official test scenes using complete-scene
reconstruction. A FastAPI service performs tiled CPU inference, computes cloud coverage over valid pixels and produces exports, and a
React interface presents interactive results. At the checkpoint's validation-selected threshold (0.40), the scene-averaged
valid-pixel test IoU is **0.6959** and Dice is **0.7952** on the 20 official test scenes; the literal all-pixel protocol
is lower because it scores zero-filled nodata margins.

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
Saeedi, IGARSS 2019), have been proposed for Landsat 8. General encoder-decoder segmentation work includes FCN (Long, Shelhamer and
Darrell, CVPR 2015) and SegNet (Badrinarayanan, Kendall and Cipolla, IEEE TPAMI 2017); U-Net adds long skip connections that preserve
fine boundaries at moderate data sizes, which motivates its use here.

## 7. Limitations of existing methods
Rule-based methods use hand-tuned thresholds that can struggle with thin cloud, bright surfaces and varying conditions; many
published tools are not packaged for easy interactive inspection. Fmask (Zhu and Woodcock, 2012) relies on spectral and thermal tests
with explicit thresholds, while Cloud-Net (Mohajerani and Saeedi, 2019) learns cloud appearance directly from labelled patches. This
project focuses on a reproducible, inspectable end-to-end pipeline rather than claiming a new segmentation architecture.

## 8. Proposed system
A trained U-Net producing per-pixel cloud scores, thresholded on a validation-selected value, wrapped by a service that validates inputs,
tiles large images, reports coverage on valid pixels, and exposes mask, probability map, report and comparison exports through a web interface.

## 9. Literature review
Core references: Ronneberger, Fischer and Brox, "U-Net: Convolutional Networks for Biomedical Image Segmentation" (2015, arXiv:1505.04597);
Mohajerani and Saeedi, "Cloud-Net: An End-to-End Cloud Detection Algorithm for Landsat 8 Imagery" (IGARSS 2019, doi:10.1109/IGARSS.2019.8898776); Mohajerani, Krammer and Saeedi (MMSP 2018,
doi:10.1109/MMSP.2018.8547095); Milletari, Navab and Ahmadi, "V-Net" (2016) for Dice loss; Long, Shelhamer and Darrell, "Fully
Convolutional Networks for Semantic Segmentation" (CVPR 2015); and Badrinarayanan, Kendall and Cipolla, "SegNet" (IEEE TPAMI 2017).
These works supply the encoder-decoder, skip-connection and Dice-loss foundations used in this implementation.

## 10. Dataset description
38-Cloud: 38 Landsat 8 scenes cut into 384 × 384 patches (8,400 training, 9,201 test), four bands, manual pixel-level cloud masks with thin
cloud and haze labelled as cloud, Apache 2.0. Test labels are complete-scene masks. See `docs/dataset.md`.
The Kaggle distribution was verified: all 8,400 training names have four bands and a per-patch ground truth, all 9,201 test names have four
bands, and all 20 test scenes have complete rectangular tile grids and a matching `Entire_scene_gts` mask. The optional nonempty list contains
5,155 training patches. The deterministic scene split assigns 14 scenes / 4,009 nonempty patches to training and 4 scenes / 1,146 patches to
validation; the official 20 test scenes are untouched. Test scene masks use an inverted 0/1 encoding (0 = cloud, 1 = clear; verified
against the imagery), while training masks are 0/255; the evaluation code converts both to cloud = 1 explicitly. On the nonempty training patches the cloud class covers 49.0% of pixels overall (372,429,305 of 760,135,680),
with strong scene-to-scene variation from near 0% to 93%; a 300-patch spot-check found no cloud labels on nodata pixels.

## 11. Data preprocessing
Name-based band matching, fixed band order, 16-bit scaling, training-only mean/std normalization, nodata mask (all bands zero), flip/rotation
augmentation. See `docs/methodology.md`. The persisted training-scene statistics are mean = (0.24537, 0.24193, 0.25696, 0.28314) and
std = (0.13343, 0.12708, 0.13077, 0.12733) for red, green, blue, NIR, computed from 550,280,460 valid pixels in the 4,009 training patches
(`artifacts/normalization.json`).

## 12. U-Net architecture
Four encoder blocks, a bottleneck, a decoder with skip connections and a 1×1 logit head. The network is width-configurable. The shipped
CPU-trained checkpoint uses 16/32/64/128 encoder filters and a 256-filter bottleneck: 1.94 M parameters (about 7.8 MB in float32). The
full-width 32/64/128/256 + 512 configuration (7.76 M parameters) remains available for GPU training.

## 13. Training methodology
Scene-level train/validation split, AdamW (lr 1e-3, weight decay 1e-4), ReduceLROnPlateau on validation loss, early stopping on
validation IoU, seeded. The CPU-only run used batch size 4, fp32, at most 10 epochs and patience 2, with 1,000 training and 400 validation
patches (interleaved across all 14 training and all 4 validation scenes). It ran 7 epochs; epoch 5 was best (validation IoU 0.8226) and
the validation threshold sweep selected 0.40 (IoU 0.8249). Training took 4,931 s (82 minutes) on an 8-core CPU; the full history is in
`artifacts/metrics/training_history.json`.

## 14. Loss functions
0.5 × BCE + 0.5 × Dice, restricted to valid pixels; rationale in `docs/methodology.md`.

## 15. Evaluation metrics
IoU, Dice, precision, recall, pixel accuracy from confusion counts, per scene then averaged; official (all-pixel) and valid-pixel protocols.

## 16. Experimental results
The checkpoint's validation-selected threshold (**0.40**) was applied unchanged to the 20 official test scenes. Table 1 reports
scene-averaged and pooled metrics for both protocols; Table 2 gives the per-scene valid-pixel results.

**Table 1. Test metrics (threshold 0.40, 20 scenes).**

| Protocol | Aggregation | IoU | Dice | Precision | Recall | Accuracy |
|---|---|---:|---:|---:|---:|---:|
| Valid pixels (product metric) | Scene average | 0.6959 | 0.7952 | 0.8671 | 0.7640 | 0.8831 |
| Valid pixels (product metric) | Pooled | 0.7865 | 0.8805 | 0.9385 | 0.8292 | 0.8830 |
| Official all pixels | Scene average | 0.3132 | 0.4429 | 0.3392 | 0.7640 | 0.5513 |
| Official all pixels | Pooled | 0.3670 | 0.5370 | 0.3971 | 0.8292 | 0.5433 |

The literal all-pixel protocol is much lower than the valid-pixel protocol because the model emits cloud probability on zero-filled
nodata margins; those margins are labelled clear in the reference and are excluded by the service. The pooled all-pixel confusion
matrix contains 517.5 M false positives versus 22.3 M on valid pixels, and the difference is entirely on nodata. The product therefore
reports the valid-pixel protocol, which excludes nodata from predictions, loss and coverage. Confusion counts and per-scene rows for
both protocols are in `artifacts/metrics/metrics.json`, `metrics.csv` and `scene_evaluation_results.csv`.

**Table 2. Per-scene valid-pixel metrics.**

| Scene | IoU | Dice | Precision | Recall | Accuracy |
|---|---:|---:|---:|---:|---:|
| `LC08_L1TP_003052_20160120_20170405_01_T1` | 0.5581 | 0.7164 | 0.9989 | 0.5584 | 0.7778 |
| `LC08_L1TP_018008_20160520_20170324_01_T1` | 0.7397 | 0.8504 | 0.9555 | 0.7661 | 0.7587 |
| `LC08_L1TP_029032_20160720_20170222_01_T1` | 0.0572 | 0.1082 | 0.2659 | 0.0679 | 0.9978 |
| `LC08_L1TP_029041_20160720_20170222_01_T1` | 0.7855 | 0.8798 | 0.8651 | 0.8951 | 0.9255 |
| `LC08_L1TP_029044_20160720_20170222_01_T1` | 0.8921 | 0.9430 | 0.9684 | 0.9189 | 0.9389 |
| `LC08_L1TP_032030_20160420_20170223_01_T1` | 0.9693 | 0.9844 | 0.9925 | 0.9764 | 0.9704 |
| `LC08_L1TP_032035_20160420_20170223_01_T1` | 0.7968 | 0.8869 | 0.8948 | 0.8792 | 0.9794 |
| `LC08_L1TP_032037_20160420_20170223_01_T1` | 0.5824 | 0.7361 | 0.9212 | 0.6129 | 0.9990 |
| `LC08_L1TP_034029_20160520_20170223_01_T1` | 0.7666 | 0.8679 | 0.9832 | 0.7768 | 0.8385 |
| `LC08_L1TP_034033_20160520_20170223_01_T1` | 0.9234 | 0.9602 | 0.9816 | 0.9397 | 0.9406 |
| `LC08_L1TP_034037_20160520_20170223_01_T1` | 0.6462 | 0.7851 | 0.9714 | 0.6587 | 0.9837 |
| `LC08_L1TP_035029_20160120_20170224_01_T1` | 0.9920 | 0.9960 | 0.9994 | 0.9926 | 0.9920 |
| `LC08_L1TP_035035_20160120_20170224_01_T1` | 0.5059 | 0.6719 | 0.5705 | 0.8171 | 0.8916 |
| `LC08_L1TP_039035_20160320_20170224_01_T1` | 0.6310 | 0.7738 | 0.9470 | 0.6541 | 0.8523 |
| `LC08_L1TP_050024_20160520_20170324_01_T1` | 0.8334 | 0.9092 | 0.9870 | 0.8427 | 0.8936 |
| `LC08_L1TP_063012_20160920_20170221_01_T1` | 0.6364 | 0.7778 | 0.9931 | 0.6392 | 0.6392 |
| `LC08_L1TP_063013_20160920_20170221_01_T1` | 0.6377 | 0.7788 | 0.9964 | 0.6392 | 0.6610 |
| `LC08_L1TP_064012_20160420_20170223_01_T1` | 0.6267 | 0.7705 | 0.6543 | 0.9369 | 0.7645 |
| `LC08_L1TP_064015_20160420_20170223_01_T1` | 0.3403 | 0.5078 | 0.3953 | 0.7099 | 0.8590 |
| `LC08_L1TP_066014_20160520_20170223_01_T1` | 0.9981 | 0.9990 | 0.9994 | 0.9987 | 0.9981 |

Validation IoU was 0.8226 at epoch 5; the validation threshold sweep selected 0.40 with IoU 0.8249. The optional RGB vs
RGB+NIR comparison was **not run** in this CPU-only build, so no `rgb_vs_rgbnir.json` is reported.

![Training and validation loss](../artifacts/metrics/training_loss.png)

![Validation examples](../artifacts/metrics/validation_examples.png)

![Model performance page showing the measured test metrics](images/performance.png)

![Valid-pixel pooled confusion matrix](../artifacts/metrics/confusion_matrix.png)

![Official test scenes: RGB, reference and prediction](../artifacts/metrics/prediction_comparisons.png)

## 17. System architecture
See `docs/architecture.md`: shared `ml/` package, FastAPI service (model service, analysis store, rendering, exports), React frontend,
deployment on Vercel and Render with a versioned, checksum-verified model artifact.

## 18. Application implementation
Backend: GeoTIFF inspection and band confirmation, concurrency guard, temporary self-cleaning storage, threshold recompute from stored
16-bit scores, five exports. Frontend: analysis workspace, comparison slider with zoom/pan and an animated reveal of the real mask,
coverage analytics, session history, sample gallery, performance dashboard, methodology pages, a 3D Earth illustration, dark/light themes.
Testing: automated suites for the ML package, API and frontend (counts in the README), and an end-to-end browser run during development.

![Analysis workspace showing a real sample prediction and coverage](images/analysis-sample.png)

## 19. Results and discussion
The model reaches a valid-pixel scene-averaged IoU of 0.6959 (Dice 0.7952), with
large scene-to-scene variation. Eighteen scenes exceed IoU 0.5; the best are `LC08_L1TP_066014_20160520_20170223_01_T1`
(0.9981) and `LC08_L1TP_035029_20160120_20170224_01_T1` (0.9920), where cloud fields are large and
well separated. The weakest is `LC08_L1TP_029032_20160720_20170222_01_T1` (0.0572), a nearly clear scene with a
very small cloud area; the model finds only a fraction of those pixels and also adds sparse false positives, so IoU is unstable
despite 0.9978 pixel accuracy. `LC08_L1TP_064015_20160420_20170223_01_T1` (0.3403) is the next weakest, with
low precision (0.395) on scattered cloud. `LC08_L1TP_003052_20160120_20170405_01_T1` illustrates the opposite regime:
precision is 0.999 but recall is 0.558, so the model is conservative on thin/haze cloud.

The validation threshold sweep is flat around the chosen point (0.35 → 0.8197, 0.40 → 0.8249, 0.45 → 0.8248, 0.50 → 0.8226),
which is why 0.40 was retained. A diagnostic sweep on one test scene showed that a lower threshold raises IoU (0.40 → 0.558,
0.10 → 0.690) by recovering thin cloud, but the test scenes were not used to select the deployed threshold; doing so would
invalidate the evaluation. The gap between validation patch IoU (0.825) and test scene IoU (0.6959) is
the main limitation: the four validation scenes are not representative of all twenty test scenes, and the reduced CPU model was
trained on 1,000 patches. The sample gallery exposes the bright-surface failure mode: clear snow patches receive non-zero cloud
coverage even though their reference is 0% (1.86% vs 0%, and 14.66% vs 0.22%), while a mid-cloud patch is under-segmented
(34.52% vs 53.66%). The RGB vs RGB+NIR experiment was not run.

## 20. Limitations
See `docs/methodology.md`. Additionally: evaluated only on 38-Cloud; the hosted instance limits image size; coverage values are model
predictions; deployment tested only as described in `docs/deployment.md`.

## 21. Future enhancements
Cloud-shadow class; additional datasets and sensors; confidence calibration; georeferenced outputs and map overlays; GPU inference;
alternative architectures; batch processing.

## 22. Conclusion
StratoSense delivers a reproducible four-band cloud-segmentation pipeline, a real trained U-Net checkpoint, official scene-level
evaluation, a CPU inference service and an interactive React interface. On the 20 official test scenes the validation-selected
threshold 0.40 gives a valid-pixel scene-averaged IoU of 0.6959 and Dice of 0.7952
(pooled IoU 0.7865); the literal all-pixel protocol is lower because nodata margins are scored. The
system is honest about its limits: thin cloud, bright snow and scene-to-scene variation remain failure modes, and the reduced
CPU model is smaller than the full-width configuration. Automated tests (152 Python, 39 frontend) and a local Docker verification
(35 checks) pass; public deployment remains an external step requiring accounts and a hosted model artifact.

## 23. References
1. Zhu, Z., Woodcock, C. E. (2012). Object-based cloud and cloud shadow detection in Landsat imagery. *Remote Sensing of Environment*,
   118, 83–94. doi:10.1016/j.rse.2011.10.028.
2. Ronneberger, O., Fischer, P., Brox, T. (2015). U-Net: Convolutional Networks for Biomedical Image Segmentation. *MICCAI 2015*,
   LNCS 9351, 234–241. arXiv:1505.04597.
3. Mohajerani, S., Saeedi, P. (2019). Cloud-Net: An End-to-End Cloud Detection Algorithm for Landsat 8 Imagery. *IGARSS 2019*, 1029–1032.
   doi:10.1109/IGARSS.2019.8898776.
4. Mohajerani, S., Krammer, T. A., Saeedi, P. (2018). A cloud detection algorithm for remote sensing images using fully convolutional
   neural networks. *IEEE MMSP 2018*. doi:10.1109/MMSP.2018.8547095.
5. Milletari, F., Navab, N., Ahmadi, S.-A. (2016). V-Net: Fully Convolutional Neural Networks for Volumetric Medical Image Segmentation.
   *3DV 2016*. arXiv:1606.04797.
6. Long, J., Shelhamer, E., Darrell, T. (2015). Fully Convolutional Networks for Semantic Segmentation. *CVPR 2015*. arXiv:1411.4038.
7. Badrinarayanan, V., Kendall, A., Cipolla, R. (2017). SegNet: A Deep Convolutional Encoder-Decoder Architecture for Image
   Segmentation. *IEEE TPAMI*, 39(12), 2481–2495. arXiv:1511.00561.
8. 38-Cloud dataset: Mohajerani, S., Krammer, T. A., Saeedi, P., Apache License 2.0.
   https://github.com/SorourMo/38-Cloud-A-Cloud-Segmentation-Dataset
