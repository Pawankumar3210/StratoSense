# StratoSense

**Satellite Cloud Intelligence, Pixel by Pixel.**

StratoSense detects clouds in four-band (Red, Green, Blue, Near-Infrared) Landsat 8 imagery with a U-Net trained on the
[38-Cloud](https://github.com/SorourMo/38-Cloud-A-Cloud-Segmentation-Dataset) dataset. It reports cloud coverage over the valid
pixels and lets you inspect, compare and export the result.

![StratoSense overview](docs/images/overview-light.png)

![Analysis workspace with a real sample prediction](docs/images/analysis-sample.png)

## Project status

**The full pipeline has been run on the real 38-Cloud dataset: the model is trained, evaluated on all 20 official test scenes, and served
locally. The only mandatory unfinished item is public hosting, which needs external accounts and a hosted model artifact; the
optional RGB vs RGB+NIR comparison was not run.**

| Area | State |
|---|---|
| Real 38-Cloud data: extraction, grid validation, scene split, normalization | Verified: 8,400 training patches, 9,201 test patches, all 20 test scenes complete, 5,155 non-empty training names |
| ML package: data loading, scene split, normalization, U-Net, BCE+Dice loss, metrics, tiled inference, training, official scene-level evaluation, checkpointing | Built and run on the real data; **152 Python tests** pass; checkpoint and metrics generated |
| FastAPI backend: GeoTIFF validation and band confirmation, predict, threshold recompute, images, 5 exports, samples, performance, model info, checksum-verified model download, temp storage, concurrency guard | Built and tested; exercised end to end with the real checkpoint |
| React app: analysis workspace, comparison slider, zoom/pan, animated mask reveal, coverage analytics, exports, session history, gallery, performance dashboard, mission/methodology/about, 3D Earth illustration, dark/light themes, logo kit | Built; **39 frontend tests** pass; checked in a real browser |
| Training notebooks (`01` exploration, `02` Colab training) | Written; the real-data checks and CPU training were run with the repository scripts, not the Colab notebook |
| Docs: dataset, methodology, architecture, deployment, model card, complete report, slides outline, 35 viva Q&As | Written; the report contains the measured results and no placeholders |
| Dockerfile, `render.yaml`, `vercel.json`, `scripts/verify_deployment.py` | Docker image built and run locally; verifier passed **35 checks**; Render/Vercel were **not** run |
| **Verified on the real 38-Cloud data** | **Yes** |
| **Trained model, test-set metrics** | **Yes** — valid-pixel scene-averaged IoU **0.6959**, Dice **0.7952** at threshold 0.40 |
| **Public deployment** | **Not yet** — nothing is live; local Docker deployment is verified |

### Measured test results (20 official scenes, threshold 0.40)

| Protocol | IoU | Dice | Precision | Recall | Accuracy |
|---|---:|---:|---:|---:|---:|
| Valid pixels, scene average (product metric) | 0.6959 | 0.7952 | 0.8671 | 0.7640 | 0.8831 |
| Valid pixels, pooled | 0.7865 | 0.8805 | 0.9385 | 0.8292 | 0.8830 |
| Official all pixels, scene average | 0.3132 | 0.4429 | 0.3392 | 0.7640 | 0.5513 |
| Official all pixels, pooled | 0.3670 | 0.5370 | 0.3971 | 0.8292 | 0.5433 |

The all-pixel protocol is lower because it scores zero-filled nodata margins, where the model emits cloud probability; the service excludes
nodata, so valid-pixel metrics are the product metric. Full tables, per-scene results and failure analysis are in
[`docs/project_report.md`](docs/project_report.md) and `artifacts/metrics/`.

## Reproduce and deploy
1. **Data**: download 38-Cloud (Kaggle `sorour/38cloud-cloud-segmentation-in-satellite-images`) and set `STRATOSENSE_DATA_ROOT`.
2. **Train**: `python -m ml.train --data-root "$STRATOSENSE_DATA_ROOT"`; the shipped checkpoint is the CPU run described in
   `docs/methodology.md`. Re-running changes the checksum, so update `MODEL_SHA256` wherever the model is served.
3. **Evaluate**: `python -m ml.evaluate --data-root "$STRATOSENSE_DATA_ROOT"`; writes `artifacts/metrics/`.
4. **Samples**: `python -m ml.prepare_samples --data-root "$STRATOSENSE_DATA_ROOT"`; the six real samples are generated in `samples/`.
5. **Run locally**: commands below; with `MODEL_PATH` set, `/ready` returns 200 and `/performance` serves the measured metrics.
6. **Publish**: follow `docs/deployment.md` to host the model artifact, deploy the API and frontend, and run
   `python scripts/verify_deployment.py --api ... --frontend ...`.

## Run locally
```bash
python -m venv .venv && source .venv/bin/activate
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements-dev.txt && pip install -e .
pytest && ruff check .

# API (second terminal), using the shipped checkpoint.
cd backend && MODEL_PATH=artifacts/checkpoints/stratosense_unet.pth \
  MODEL_SHA256=007c153818a4f444d37f827203afd9cc392b2d3e6fc9476f829d009d3b1c3531 \
  SAMPLES_DIR=samples uvicorn app.main:app --port 8000

# Frontend (third terminal)
cd frontend && echo "VITE_API_BASE_URL=http://localhost:8000" > .env && npm install && npm run dev   # http://localhost:5173
npm run typecheck && npm test && npm run build
```
Backend settings (`.env.example`): `MODEL_PATH`, `MODEL_ARTIFACT_URL` + `MODEL_SHA256`, `MAX_UPLOAD_MB`, `MAX_IMAGE_PIXELS`, `CORS_ORIGINS`, …

## How it works
Four 16-bit bands → fixed band order and nodata mask → normalization with training-only statistics → tiled U-Net (384 px, overlapping, blended)
→ per-pixel cloud scores → validation-selected threshold → mask and coverage = cloud pixels / valid pixels. Details: `docs/methodology.md`,
`docs/architecture.md`.

Design choices that matter: scene-level train/validation split (no spatial leakage); official test protocol reproduced by stitching complete
scenes, reported both on all pixels and on valid pixels; the threshold is tuned on validation only; uploads need confirmed band order; the 3D
Earth is a labelled illustration and no model output is projected on it.

## Repository layout
`ml/` data, model, training, evaluation, inference · `backend/` FastAPI · `frontend/` React + Vite + Tailwind · `notebooks/` ·
`docs/` · `artifacts/` (metrics generated; checkpoints git-ignored) · `samples/` · `scripts/` (brand assets, deployment check) · `CLAUDE.md`.

## Limitations
Landsat-8-style 16-bit data only; thin cloud/haze counts as cloud; shadows not modelled; scores are not calibrated probabilities; CPU inference
limits image size (default 2048 × 2048); results are measured on 38-Cloud only. The hosted instance may sleep on free plans (see deployment guide).

## Attribution
Dataset: 38-Cloud by S. Mohajerani and P. Saeedi (Apache 2.0); citations in `docs/dataset.md`. Fonts: IBM Plex Sans (SIL OFL). Globe texture: a Blue Marble
equirectangular image shipped in the MIT-licensed `three-globe` package; Blue Marble imagery originates from NASA, but confirm provenance on NASA's Visible Earth
before redistributing. 3D rendering: Three.js, React Three Fiber, drei. Charts: Recharts.

## Team and licence
StratoSense contributors. The source code is released under the **Apache License 2.0**; see
[`LICENSE`](LICENSE). The 38-Cloud dataset is distributed separately under Apache 2.0 and is
not redistributed here beyond a few attributed demonstration patches.
