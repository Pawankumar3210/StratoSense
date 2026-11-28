# Build from the repository root:  docker build -f backend/Dockerfile -t stratosense-api .
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PYTHONPATH=/app:/app/backend

WORKDIR /app

# Runtime libraries required by the rasterio wheel and PyTorch's CPU kernels.
RUN apt-get update && apt-get install -y --no-install-recommends libexpat1 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# CPU-only PyTorch (no GPU is assumed in production), then the API requirements.
RUN pip install torch --index-url https://download.pytorch.org/whl/cpu
COPY backend/requirements.txt backend/requirements.txt
RUN pip install -r backend/requirements.txt

# Application code, the shared ML package, published evaluation results and demo samples.
# The model checkpoint is NOT baked in: it is downloaded at startup from MODEL_ARTIFACT_URL
# and verified with MODEL_SHA256.
COPY ml ml
COPY backend/app backend/app
COPY artifacts/metrics artifacts/metrics
COPY samples samples

RUN useradd --create-home --uid 10001 app && mkdir -p /app/artifacts/checkpoints && chown -R app /app
USER app
WORKDIR /app/backend

EXPOSE 10000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD python -c "import os,urllib.request as u; u.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\",\"10000\")}/api/v1/health', timeout=4)"

# A single worker: analysis results live in this process's memory and temp directory.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000} --workers 1"]
