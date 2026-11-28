# Methodology

## Task
Binary semantic segmentation of clouds (positive class) in four-band Landsat 8 imagery, followed by cloud-coverage estimation
over valid pixels: `coverage = predicted cloud pixels / valid pixels × 100`.

## Data and splits
38-Cloud (see `dataset.md`). Bands are matched by patch **name** and stacked as red, green, blue, near-infrared.
Validation scenes (20% of the training *scenes*, chosen deterministically by seeded SHA-256 ranking) are held out whole so that
neighbouring tiles of one scene never appear in both training and validation. The 20 official test scenes are used once, for
final evaluation.

## Preprocessing (shared by training and serving: `ml/preprocessing.py`)
1. Require `(4, H, W)` `uint16` input in the fixed band order.
2. Validity mask: a pixel is nodata only if all four bands equal zero.
3. Scale by 65,535, then normalize with per-band mean/std computed on valid pixels of **training scenes only** and saved with
   the checkpoint. Uploaded images are never normalized with their own statistics.
4. Nodata pixels become 0 after normalization and are excluded from the loss, the metrics and the coverage figure.
Augmentation (training only): the eight flip/rotation transforms, applied identically to image, mask and validity mask.

## Model (`ml/model.py`)
U-Net from scratch in PyTorch: four encoder blocks (two 3×3 conv + BatchNorm + ReLU each, then 2×2 max-pool),
a bottleneck block, and a decoder with transposed-convolution upsampling, skip-connection concatenation and conv blocks.
Padding 1 keeps the output at 384 × 384; the head is a 1×1 convolution returning logits (sigmoid applied at prediction time).

The architecture is width-configurable. The product checkpoint in this repository was trained on a CPU-only host with
**16, 32, 64, 128** encoder filters and a **256**-filter bottleneck (1.94 M parameters, about 7.8 MB in float32). This is the
documented hardware-driven deviation from the original 32/64/128/256 + 512 configuration (7.76 M parameters, about 31 MB),
which remains available via `--encoder-filters 32 64 128 256 --bottleneck-filters 512` for GPU training.

## Loss (`ml/losses.py`)
`0.5 · BCEWithLogits + 0.5 · soft Dice` (smoothing 1.0), both restricted to valid pixels. BCE gives stable per-pixel gradients;
Dice optimizes region overlap and is insensitive to class imbalance. Computed in float32 even under mixed precision.

## Training (`ml/train.py`)
AdamW (lr 1e-3, weight decay 1e-4), ReduceLROnPlateau on validation loss, early stopping on validation IoU, seeded. The best
epoch is chosen by validation IoU. The **decision threshold** is then selected from 0.05–0.95 on validation patches only
(highest pooled IoU; ties go to the value closest to 0.5), and saved in the checkpoint.

The shipped checkpoint was trained on CPU in float32 with batch size 4, at most 10 epochs and early-stopping patience 2. From the
4,009 nonempty training-scene patches and 1,146 validation-scene patches, the CPU run used the first 1,000 and 400 respectively
(interleaved across all scenes, not a single-scene block). It ran 7 epochs; epoch 5 was best with validation IoU 0.8226, and the
validation threshold sweep selected **0.40** (IoU 0.8249). Neighbouring thresholds are close (0.35 → 0.8197, 0.45 → 0.8248,
0.50 → 0.8226), so the choice is stable over roughly 0.35–0.50; low thresholds over-predict (0.05 → 0.5414) and high thresholds
under-predict (0.95 → 0.5192). Training took 4,931 s (about 82 minutes). Mixed precision is enabled only on CUDA; the CPU run used
fp32 because bf16 autocast is not reliable on the available AVX2-only CPU.

## Evaluation (`ml/evaluate.py`, `ml/metrics.py`)
Official protocol: predict every test patch, stitch the non-overlapping 384×384 tiles by the positions encoded in their names,
centre-crop to the reference mask, score each complete scene, average over scenes. The Kaggle `Entire_scene_gts` TIFFs use an
inverted 0/1 encoding (0 = cloud, 1 = clear), so `decode_scene_mask` converts them to cloud = 1; per-patch training masks are 0/255. Metrics (cloud = positive): IoU, Dice, precision,
recall, pixel accuracy, plus pooled confusion counts. Two variants are reported: official (all pixels, as the official script)
and valid-pixel (nodata excluded). Undefined cases are handled explicitly (IoU/Dice = 1 for two empty masks; precision/recall
are undefined, not zero, with no predictions/positives, and skipped when averaging with the count reported).

## Inference on arbitrary sizes (`ml/inference.py`)
Overlapping 384-px tiles (96 px overlap) with a triangular blending window, zero padding for small images, padding removed after.
A test proves tiled inference equals whole-image inference exactly for a pixelwise model (no seams or border errors).
Probabilities are stored to 16-bit precision so threshold changes recompute the mask and coverage without re-running the network.

## Optional experiment: RGB vs RGB + NIR
Two models with identical splits and settings, evaluated on the same test scenes (`ml/compare.py`). The generated conclusion only
reports what the numbers show.

## Limitations
Landsat 8 Level-1 digital numbers only; thin cloud and haze count as cloud (dataset labelling); cloud shadows are not a class;
bright surfaces can be confused with cloud; scores are not calibrated probabilities; CPU inference limits image size; results depend
on training data coverage and were measured only on the 38-Cloud test scenes.
