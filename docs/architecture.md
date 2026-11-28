# Architecture and decisions

```
 38-Cloud (Landsat 8, 4 bands)                      user GeoTIFF (4 bands, uint16)
        │                                                     │
        ▼                                                     ▼
 ml/dataset.py ─► ml/preprocessing.py ◄───────────── backend/app/utils/validation.py
 (name matching,   (validity mask, training-only       (band check + confirmation,
  scene-level split) normalization)                     size/type limits)
        │                        │
        ▼                        ▼
 ml/train.py (CPU or GPU) ─► checkpoint (.pth + normalization + threshold)
        │                        │  packaged as a versioned artifact, SHA-256 verified (public hosting pending)
        ▼                        ▼
 ml/evaluate.py          backend/app/services/model_service.py (load once)
 (scene reconstruction)          │
        │                        ▼
        ▼               ml/inference.py (tiled) ─► analysis_service (16-bit scores, temp storage)
 artifacts/metrics/*             │                              │
        │                        ▼                              ▼
        └──────► FastAPI /api/v1 (predict, analyses, images, exports, performance, samples)
                                 │
                                 ▼
                      React frontend (Vercel)
```

## Key decisions
| Decision | Reason |
|---|---|
| Single `ml/` package imported by training, evaluation and the backend | Preprocessing and inference cannot drift between training and serving. |
| `preprocessing.py`, `dataset.py`, `scene.py` NumPy-only | Easy to test, no PyTorch needed to validate data handling. |
| Strict failures instead of silent coercion | Wrong dtype, band count, labels or checksums are rejected, never guessed. |
| Nodata = all four bands zero; excluded from loss, metrics and coverage | Matches the black scene margin. |
| Normalization from training scenes only, stored in the checkpoint | No leakage; identical transform at serve time. |
| Width-configurable U-Net; shipped CPU checkpoint uses 16/32/64/128 + 256 | Trains in about 82 minutes on an 8-core CPU; the full-width configuration remains available for GPU runs. |
| Scene-level split by seeded SHA-256 ranking | Deterministic, no spatial leakage between train and validation. |
| Threshold selected on validation, stored in the checkpoint | Test scenes stay untouched. |
| Official test protocol reproduced (non-overlapping tiles, centred crop) plus a valid-pixel variant | Comparable with published numbers and correct for the product. |
| Two-step upload (`/uploads` → `/predict`) | Lets the user verify bands from previews before anything runs; ambiguous files need explicit confirmation. |
| 16-bit stored scores; threshold changes recompute mask/coverage server-side | Exact, fast, consistent with exports; no model re-run. |
| `/ready` is 503 until a real model loads; no fallback model | Honest status; `/health` stays 200 for platform probes. |
| Model downloaded at startup from `MODEL_ARTIFACT_URL`, SHA-256 verified | Keeps weights out of git; protects integrity. |
| One worker, concurrency guard, image-size cap, TTL storage | Safe on small CPU hosts; uploads never stored permanently. |
| Frontend: React + Tailwind v4 tokens; globe and charts lazy-loaded | Fast first load; theme by swapping CSS variables. |
| The 3D Earth is a labelled illustration; no model output is projected on it | No georeferenced reprojection exists, so none is claimed. |

## Backend layout
`app/main.py` factory and lifespan · `app/config.py` · `app/api/` routes · `app/services/` model, analysis, images, exports, samples, performance ·
`app/utils/` validation, temp storage, errors · `app/schemas/` Pydantic models. API reference: `/docs` on a running server.

## Testing strategy
Unit tests with hand-verifiable values; geometric correctness of scene reconstruction via a synthetic perfect detector; tiled-versus-full inference
equality; API tests with a test-only untrained checkpoint (plumbing, never accuracy); frontend component and flow tests; a post-deployment
verification script (`scripts/verify_deployment.py`). Synthetic fixtures mimic dataset *structure* only and are never presented as real data.
