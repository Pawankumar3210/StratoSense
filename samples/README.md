# Demonstration samples

Six attributed 38-Cloud patches from **validation scenes** (held out from model training), chosen
to span clear to fully clouded skies. Each sample has a four-band `uint16` GeoTIFF (band order
red, green, blue, NIR with band descriptions), an RGB preview and the reference mask.

| ID | Reference cloud | Model prediction (threshold 0.40) | Scene |
|---|---:|---:|---|
| sample-01 | 0.0% | 1.86% | LC08_L1TP_064014_20160420_20170223_01_T1 |
| sample-02 | 0.22% | 14.66% | LC08_L1TP_011002_20160620_20170323_01_T1 |
| sample-03 | 18.79% | 16.06% | LC08_L1TP_034034_20160520_20170223_01_T1 |
| sample-04 | 53.66% | 34.52% | LC08_L1TP_034034_20160520_20170223_01_T1 |
| sample-05 | 91.99% | 90.46% | LC08_L1TP_002054_20160520_20170324_01_T1 |
| sample-06 | 100.0% | 100.0% | LC08_L1TP_064014_20160420_20170223_01_T1 |

The prediction column was measured through the local API with the shipped checkpoint at threshold 0.40. It is
shown to make the failure modes visible (clear snow can be over-predicted; thin/mid cloud can be under-predicted),
not as a claim that these six patches represent the test set.

Generated with:

```bash
python -m ml.prepare_samples --data-root "$STRATOSENSE_DATA_ROOT" --out-dir samples --n 6
```

`manifest.json` is the source of truth consumed by the API. Do not add images from other sources:
every sample must have the matching four-band input.

Attribution: 38-Cloud dataset by S. Mohajerani and P. Saeedi (Simon Fraser University),
Apache License 2.0. https://github.com/SorourMo/38-Cloud-A-Cloud-Segmentation-Dataset
