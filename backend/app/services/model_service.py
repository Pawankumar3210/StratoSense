"""Loads the trained checkpoint once and reports honest readiness.

States: ``loading`` -> ``ready`` | ``unavailable`` (no checkpoint) | ``failed`` (could not be
downloaded, verified or loaded). There is never a fallback or placeholder model.
"""

from __future__ import annotations

import logging
import threading
import urllib.request
from dataclasses import dataclass
from pathlib import Path

from app.config import Settings
from app.utils.errors import ApiProblem
from ml.checkpoint import CheckpointError, LoadedModel, load_checkpoint, sha256_file

logger = logging.getLogger("stratosense.model")


@dataclass
class ModelStatus:
    state: str = "loading"  # loading | ready | unavailable | failed
    reason: str | None = None
    device: str | None = None

    @property
    def ready(self) -> bool:
        return self.state == "ready"


class ModelService:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.status = ModelStatus()
        self.loaded: LoadedModel | None = None
        self.device = "cpu"
        self._lock = threading.Lock()

    # -- public ------------------------------------------------------------------------
    def load(self) -> None:
        """Blocking load; safe to call from a worker thread."""
        with self._lock:
            self.status = ModelStatus(state="loading")
            self.loaded = None
            try:
                self._load()
            except _ModelUnavailable as exc:
                self.status = ModelStatus(state="unavailable", reason=str(exc))
            except Exception as exc:  # report, never crash the API
                logger.exception("Model load failed")
                self.status = ModelStatus(state="failed", reason=_client_reason(exc))

    def require(self) -> LoadedModel:
        if self.loaded is None or not self.status.ready:
            raise ApiProblem(
                503, self.status.reason or "The model is not ready yet; try again shortly."
            )
        return self.loaded

    # -- internals ---------------------------------------------------------------------
    def _load(self) -> None:
        s = self.settings
        path = s.resolved_model_path
        if not path.is_file():
            if not s.model_artifact_url:
                raise _ModelUnavailable(
                    f"No model checkpoint found at '{s.model_path}' and MODEL_ARTIFACT_URL is not set. "
                    "Train the model and provide the artifact (see docs/deployment.md)."
                )
            self._download(s.model_artifact_url, path)
        if s.model_sha256:
            actual = sha256_file(path)
            if actual.lower() != s.model_sha256.lower():
                raise RuntimeError(
                    "Model checksum mismatch: the checkpoint does not match MODEL_SHA256."
                )
        try:
            import torch
        except ImportError as exc:
            raise RuntimeError("PyTorch is not installed on this server.") from exc

        want = s.model_device
        device = (
            "cuda"
            if (want == "auto" and torch.cuda.is_available())
            else ("cpu" if want == "auto" else want)
        )
        if device == "cuda" and not torch.cuda.is_available():
            raise RuntimeError("MODEL_DEVICE=cuda but no GPU is available.")
        loaded = load_checkpoint(path, device)
        if not loaded.is_four_band:
            raise RuntimeError("The checkpoint is not a four-band (R, G, B, NIR) model.")
        self.loaded, self.device = loaded, device
        self.status = ModelStatus(state="ready", device=device)
        logger.info("Model %s loaded on %s", loaded.model_version, device)

    def _download(self, url: str, dest: Path) -> None:
        if not self.settings.model_sha256:
            raise RuntimeError("MODEL_SHA256 is required when downloading the model artifact.")
        if not url.lower().startswith("https://") and self.settings.app_env == "production":
            raise RuntimeError("MODEL_ARTIFACT_URL must use https in production.")
        dest.parent.mkdir(parents=True, exist_ok=True)
        part = dest.with_suffix(dest.suffix + ".part")
        logger.info("Downloading model artifact")
        timeout = self.settings.model_download_timeout_seconds
        with urllib.request.urlopen(url, timeout=timeout) as resp, part.open("wb") as out:  # noqa: S310
            while block := resp.read(1 << 20):
                out.write(block)
        if sha256_file(part).lower() != self.settings.model_sha256.lower():
            part.unlink(missing_ok=True)
            raise RuntimeError("Downloaded model failed the SHA-256 integrity check.")
        part.replace(dest)


class _ModelUnavailable(Exception):
    pass


def _client_reason(exc: Exception) -> str:
    """Short, path-free message for /ready (details stay in the server log)."""
    if isinstance(exc, CheckpointError | RuntimeError):
        return str(exc).split(":")[0][:200]
    return "The model could not be loaded; see server logs."
