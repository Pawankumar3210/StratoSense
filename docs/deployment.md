# Deployment guide

**Status: nothing has been deployed.** Deployment needs your GitHub, Render and Vercel accounts and a trained model, none of
which could be exercised while building this project. Everything below is prepared and the verification script was tested
against a local server, but the Dockerfile has not been built and the Render/Vercel configs have not been run. Do not
describe the app as live until `scripts/verify_deployment.py` passes against your public URLs.

Order matters: **train → publish the model → deploy the API → deploy the frontend → verify.**

## 1. Train and publish the model artifact
1. Train and evaluate in Colab (`notebooks/02_model_training.ipynb`). You get `artifacts/checkpoints/stratosense_unet.pth`,
   `artifacts/normalization.json` and `artifacts/metrics/*`.
2. `python -m ml.package_model artifacts/checkpoints/stratosense_unet.pth` prints the SHA-256 and version.
3. Upload the `.pth` (about 31 MB) to a **GitHub Release** (repo → Releases → Draft a new release → attach the file) or to
   Hugging Face Hub. Copy the direct download URL; it must be `https://` and publicly readable.
4. Commit `artifacts/normalization.json` and `artifacts/metrics/` (small). Never commit `*.pth` (git-ignored).
5. Create demo samples: `python -m ml.prepare_samples --data-root <38-Cloud> --n 6`, then commit `samples/` (a few MB, attributed under Apache 2.0).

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
