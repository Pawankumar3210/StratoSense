# Deployment guide

**Status: trained model and Docker image verified locally; nothing is publicly deployed.** The image builds, loads the real
checkpoint, and passes `scripts/verify_deployment.py` against a local API + frontend (35 checks, including the performance
endpoint). Public Render/Vercel deployment still needs your accounts and a publicly reachable model artifact. Do not describe
the app as live until the verifier passes against your public URLs.

Order matters: **publish the model → deploy the API → deploy the frontend → verify.**

## 0. Verify the Docker image locally first
These commands reproduce the verification recorded above. They use the generated metrics and samples, and mount the
git-ignored checkpoint read-only:

```bash
docker build -f backend/Dockerfile -t stratosense-api .
docker run -d --name stratosense-api -p 8002:10000 \
  -e MODEL_PATH=/app/artifacts/checkpoints/stratosense_unet.pth \
  -e MODEL_SHA256=007c153818a4f444d37f827203afd9cc392b2d3e6fc9476f829d009d3b1c3531 \
  -e CORS_ORIGINS=http://localhost:4173,http://127.0.0.1:4173 \
  -v "$PWD/artifacts/checkpoints:/app/artifacts/checkpoints:ro" stratosense-api

cd frontend
VITE_API_BASE_URL=http://127.0.0.1:8002 npm run build
npm run preview -- --host 127.0.0.1 --port 4173
# in another terminal, from the repository root:
python scripts/verify_deployment.py --api http://127.0.0.1:8002 \
  --frontend http://127.0.0.1:4173 --geotiff samples/sample-03.tif --wait 5
```

A successful run ends with 35 checks passed and `/api/v1/performance` reports `available: true`. The image includes
`artifacts/metrics/`, so rebuild it after re-running evaluation.

## 1. Publish the model artifact
The shipped checkpoint is already trained and evaluated on the official test scenes; its files are in `artifacts/`. To reproduce
or train a larger GPU model, use `notebooks/02_model_training.ipynb` or `python -m ml.train --help`.
1. The artifact is `artifacts/checkpoints/stratosense_unet.pth` (git-ignored, 7.8 MB, version 1.0.0). Its SHA-256 is
   `007c153818a4f444d37f827203afd9cc392b2d3e6fc9476f829d009d3b1c3531`; regenerate it with
   `python -m ml.package_model artifacts/checkpoints/stratosense_unet.pth` if the file changes.
2. Upload the `.pth` (about 7.8 MB for the shipped CPU-scaled model) to a **GitHub Release** (repo → Releases → Draft a new release → attach the file) or to
   Hugging Face Hub. Copy the direct download URL; it must be `https://` and publicly readable.
3. Commit `artifacts/normalization.json` and `artifacts/metrics/` (small). Never commit `*.pth` (git-ignored).
4. Create demo samples: `python -m ml.prepare_samples --data-root <38-Cloud> --n 6`, then commit `samples/` (a few MB, attributed under Apache 2.0).

## 2. Backend on Render (Docker)
1. Push the repository to GitHub (see the README for the first push).
2. Render → New → **Blueprint** → select the repository. It reads `render.yaml`.
3. Set the three secrets-style variables when prompted:
   | Variable | Value |
   |---|---|
   | `MODEL_ARTIFACT_URL` | the release URL from step 1.3 |
   | `MODEL_SHA256` | the hash printed by `package_model` (the backend refuses a download that does not match) |
   | `CORS_ORIGINS` | your exact frontend origin, e.g. `https://stratosense.vercel.app` (no trailing slash, no `*`; production refuses to start otherwise) |
4. Deploy. First start downloads and verifies the model; `/api/v1/health` answers immediately and `/api/v1/ready` turns 200 once loaded.
5. Note the service URL, e.g. `https://stratosense-api.onrender.com`.

**Plan and memory (verified against Render's docs when this was written).** Free instances have 512 MB RAM / 0.1 CPU and spin
down after 15 minutes without traffic (about a minute to wake; the filesystem is ephemeral, so the model is re-downloaded each
cold start). Starter is 512 MB / 0.5 CPU. Standard is 2 GB / 1 CPU. PyTorch plus the model and a 2048 × 2048 image will not fit
comfortably in 512 MB, so `render.yaml` selects **Standard**. Confirm current plans and prices on Render's pricing page. If you
demonstrate on a sleeping plan, open the site a few minutes beforehand to wake it, and keep a sample ready.

Image size is limited by `MAX_IMAGE_PIXELS` (default 2048 × 2048 = 4,194,304) and uploads by `MAX_UPLOAD_MB` (50).
CPU inference time grows with image area; expect seconds for a 384 px sample and tens of seconds for the largest allowed image.

## 3. Frontend on Vercel
1. Vercel → Add New → Project → import the same repository; set **Root Directory** to `frontend`. Framework: Vite (also set in `vercel.json`, which adds the SPA rewrite).
2. Environment variable: `VITE_API_BASE_URL` = the Render URL (no trailing slash). Redeploy after changing it; Vite bakes it in at build time.
3. After the first deploy, copy the production URL into Render's `CORS_ORIGINS` if it differs from what you guessed, and redeploy the API.

## 4. Verify (do this before claiming it is live)
```bash
python scripts/verify_deployment.py --api https://<api> --frontend https://<app> --geotiff path/to/four_band_uint16.tif --wait 180
```
It checks: frontend loads and deep links work, API health, **real model readiness**, model info, samples, CORS (your origin allowed,
a foreign origin refused), sample prediction, threshold recompute, every rendered image, every export, a custom upload, and the
performance endpoint. Then check by hand: the browser console is clean on every page, and the layout on a phone.

## 5. Security notes
No secrets live in the frontend (only the public API URL). The API never stores uploads permanently: they are deleted after
analysis, results expire after 30 minutes and storage is capped. File names are sanitized, types and sizes validated, and
errors never expose tracebacks. There is no authentication by design, so rate limiting beyond the concurrency guard
(`MAX_CONCURRENT_PREDICTIONS`, default 1) is not provided; do not expose a large instance to untrusted traffic without a gateway.
