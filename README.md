# StratoSense

**Satellite Cloud Intelligence, Pixel by Pixel.**

StratoSense detects clouds in four-band (Red, Green, Blue, Near-Infrared) Landsat 8 imagery with a U-Net trained on the
[38-Cloud](https://github.com/SorourMo/38-Cloud-A-Cloud-Segmentation-Dataset) dataset. It reports cloud coverage over the valid
pixels and lets you inspect, compare and export the result.

![StratoSense overview](docs/images/overview-light.png)

## Project status — read this first

**All software is built and tested. The model has not been trained, because the dataset was not available while building.**
Nothing here claims accuracy, and the app shows "model not loaded" and "performance unavailable" until you complete the data steps below.

| Area | State |
|---|---|
| ML package: data loading, scene split, normalization, U-Net, BCE+Dice loss, metrics, tiled inference, training, official scene-level evaluation, RGB-vs-NIR comparison, checkpointing | Built; **151 Python tests** pass (with the backend), on synthetic fixtures |
| FastAPI backend: GeoTIFF validation and band confirmation, predict, threshold recompute, images, 5 exports, samples, performance, model info, checksum-verified model download, temp storage, concurrency guard | Built and tested; exercised end to end with the real server |
| React app: analysis workspace, comparison slider, zoom/pan, animated mask reveal, coverage analytics, exports, session history, gallery, performance dashboard, mission/methodology/about, 3D Earth illustration, dark/light themes, logo kit | Built; **39 frontend tests** pass; checked in a real browser |
| Training notebooks (`01` exploration, `02` Colab training) | Written; smoke-executed on synthetic data only |
| Docs: dataset, methodology, architecture, deployment, report draft, slides outline, 35 viva Q&As | Written; report has **[TO COMPLETE]** sections that need your real results |
| Dockerfile, `render.yaml`, `vercel.json`, `scripts/verify_deployment.py` | Written; the verifier was tested against a local server; Docker/Render/Vercel were **not** run |
| **Verified on the real 38-Cloud data** | **Not yet** |
| **Trained model, test-set metrics** | **Not yet** |
| **Public deployment** | **Not yet** — nothing is live |

## What you do next (in order)
1. **Get the data**: download 38-Cloud (Kaggle `sorour/38cloud-cloud-segmentation-in-satellite-images`) and set `STRATOSENSE_DATA_ROOT`.
2. **Check my assumptions on real data**: run `notebooks/01_data_exploration.ipynb`; tick the checklist in `docs/dataset.md`; fix anything that differs.
3. **Train and evaluate** in Colab with `notebooks/02_model_training.ipynb` (GPU). Commit `artifacts/normalization.json` and `artifacts/metrics/*`.
4. **Samples**: `python -m ml.prepare_samples --data-root "$STRATOSENSE_DATA_ROOT"`; commit `samples/`.
5. **Publish the model** and **deploy** following `docs/deployment.md`, then run `scripts/verify_deployment.py`.
6. **Finish the report** (`docs/project_report.md`) with your measured numbers and screenshots.

## Run locally
```bash
python -m venv .venv && source .venv/bin/activate
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements-dev.txt && pip install -e .
pytest && ruff check .

# API (second terminal). Without a checkpoint it reports "model unavailable" honestly.
cd backend && uvicorn app.main:app --port 8000
# or with a trained model:  MODEL_PATH=/path/to/stratosense_unet.pth SAMPLES_DIR=../samples uvicorn app.main:app --port 8000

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
`docs/` · `artifacts/` (metrics tracked; checkpoints git-ignored) · `samples/` · `scripts/` (brand assets, deployment check) · `CLAUDE.md`.

## Limitations
Landsat-8-style 16-bit data only; thin cloud/haze counts as cloud; shadows not modelled; scores are not calibrated probabilities; CPU inference
limits image size (default 2048 × 2048); results will be measured on 38-Cloud only. The hosted instance may sleep on free plans (see deployment guide).

## Attribution
Dataset: 38-Cloud by S. Mohajerani and P. Saeedi (Apache 2.0); citations in `docs/dataset.md`. Fonts: IBM Plex Sans (SIL OFL). Globe texture: a Blue Marble
equirectangular image shipped in the MIT-licensed `three-globe` package; Blue Marble imagery originates from NASA, but confirm provenance on NASA's Visible Earth
before redistributing. 3D rendering: Three.js, React Three Fiber, drei. Charts: Recharts.

## Team and licence
StratoSense contributors. The source code is released under the **Apache License 2.0**; see
[`LICENSE`](LICENSE). The 38-Cloud dataset is distributed separately under Apache 2.0 and is
not redistributed here beyond a few attributed demonstration patches.
