# CLAUDE.md — StratoSense development guide

StratoSense segments clouds in four-band (R, G, B, NIR) Landsat 8 imagery with a U-Net trained on
38-Cloud, and serves results through a FastAPI backend and a React frontend. Full product spec:
the "StratoSense Master Build Prompt" (kept by the team). This file is the working agreement.

## Non-negotiable rules
1. Never fake predictions, metrics, training curves, sample data or satellite facts. If something is
   unavailable, the UI and API say so (`/ready` is 503 until a real checkpoint is loaded).
2. Band order is a contract: `red, green, blue, nir` (`ml/config.py::BAND_ORDER`). Never reorder silently.
3. Match bands by patch **name**, never by directory order.
4. Split by **scene**, never by patch. Official test scenes are never used for tuning or threshold selection.
5. Normalization statistics come from training scenes only and are persisted (`artifacts/normalization.json`).
6. Exclude nodata pixels (all four bands == 0) from coverage statistics and from the loss/metrics.
7. Don't commit datasets, checkpoints (`*.pth`), secrets or `.env` files.
8. Don't claim something works (export, deployment, training) until it has been run and verified.
9. No auth, no database, no permanent storage of uploads.
10. No unnecessary dependencies. Add Three.js/Recharts etc. only when the feature that uses them is built.

## Layout
- `ml/` — single source of truth for data, preprocessing, scene reconstruction, (later) model/loss/metrics/train.
  `ml/preprocessing.py` is NumPy-only and is imported by both training and the backend.
- `backend/app/` — FastAPI. Imports `ml.*`; thin adapters live in `app/services` and (later) `app/ml`.
- `frontend/` — React + TypeScript + Vite + Tailwind v4. Tokens in `src/index.css`. `src/types/api.ts` mirrors backend schemas.
- `notebooks/` — thin notebooks that call tested code in `ml/`.
- `docs/` — dataset, architecture, deployment notes. `artifacts/` — metrics/checkpoints (checkpoints git-ignored).

## Commands (repo root)
```
pip install torch --index-url https://download.pytorch.org/whl/cpu      # or your platform's build
pip install -r requirements-dev.txt && pip install -e .
pytest                                    # ml/tests + backend/tests
ruff check . && ruff format --check .
(cd backend && uvicorn app.main:app --reload --port 8000)               # set MODEL_PATH etc. via env/.env
cd frontend && npm install && npm run dev                                # VITE_API_BASE_URL in frontend/.env
cd frontend && npm run typecheck && npm test && npm run build
# data work (needs the real dataset): notebooks/01_data_exploration.ipynb, then
python -m ml.compute_stats --data-root "$STRATOSENSE_DATA_ROOT"
python -m ml.train --data-root "$STRATOSENSE_DATA_ROOT" --epochs 20     # Colab GPU recommended
python -m ml.evaluate --data-root "$STRATOSENSE_DATA_ROOT"              # official test scenes, once
python -m ml.compare ; python -m ml.package_model artifacts/checkpoints/stratosense_unet.pth
python -m ml.prepare_samples --data-root "$STRATOSENSE_DATA_ROOT"
python scripts/verify_deployment.py --api <url> --frontend <url>
```

## Conventions
- Python 3.10+, type hints, ruff. Raise specific errors; no silent fallbacks.
- TypeScript strict. API calls only through `src/services/api.ts`; `src/types/api.ts` mirrors backend schemas.
- Tests accompany code. Synthetic fixtures mimic dataset *structure* only and must never be shown as real data. The backend test checkpoint is untrained and test-only.
- Prefer the simplest thing that is correct; verify against the real dataset wherever a test can only check internal consistency.

## Status
See the README "Project status" table; update it whenever a stage completes.
