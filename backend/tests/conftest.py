"""Shared fixtures.

The model used here is an *untrained, randomly initialised* tiny U-Net saved by the test suite
itself. It exercises the serving plumbing only; its predictions mean nothing. It lives in a
temporary directory and is never part of the application or its artifacts.
"""

from __future__ import annotations

import io
import time

import numpy as np
import pytest
import torch
from app.config import Settings
from app.main import create_app
from fastapi.testclient import TestClient
from rasterio.io import MemoryFile
from rasterio.transform import from_origin

from ml.checkpoint import save_checkpoint
from ml.config import BAND_ORDER
from ml.dataset import DatasetLayout
from ml.model import UNet
from ml.prepare_samples import prepare_samples
from ml.preprocessing import NormalizationStats
from ml.tests.conftest import make_fake_dataset

STATS = NormalizationStats(mean=(0.2, 0.2, 0.2, 0.3), std=(0.1, 0.1, 0.1, 0.1))


@pytest.fixture(scope="session")
def checkpoint_path(tmp_path_factory):
    torch.manual_seed(0)
    path = tmp_path_factory.mktemp("ckpt") / "test_untrained.pth"
    save_checkpoint(
        path,
        UNet(encoder_filters=(4, 8, 16, 32), bottleneck_filters=64),
        stats=STATS,
        training_config={"note": "TEST ONLY, untrained"},
        best_val_score=None,
        threshold=0.5,
        model_version="test-untrained",
        dataset={"name": "none (test fixture)"},
    )
    return path


@pytest.fixture(scope="session")
def samples_dir(tmp_path_factory):
    root = make_fake_dataset(tmp_path_factory.mktemp("fake38"))
    out = tmp_path_factory.mktemp("samples")
    prepare_samples(DatasetLayout.discover(root, "train"), out, n=3)
    return out


def make_settings(tmp_path, checkpoint_path, samples_dir, **overrides) -> Settings:
    base = dict(
        app_env="test",
        model_path=checkpoint_path,
        samples_dir=samples_dir,
        metrics_dir=tmp_path / "metrics",
        temp_dir=tmp_path / "tmp",
        cors_origins="http://localhost:5173",
        _env_file=None,
    )
    return Settings(**{**base, **overrides})


@pytest.fixture
def settings(tmp_path, checkpoint_path, samples_dir) -> Settings:
    return make_settings(tmp_path, checkpoint_path, samples_dir)


def wait_ready(client: TestClient, timeout: float = 60) -> None:
    end = time.time() + timeout
    while time.time() < end:
        if client.get("/api/v1/ready").status_code == 200:
            return
        time.sleep(0.05)
    raise AssertionError("model did not become ready: " + client.get("/api/v1/ready").text)


@pytest.fixture
def client(settings):
    with TestClient(create_app(settings), raise_server_exceptions=False) as c:
        wait_ready(c)
        yield c


@pytest.fixture
def bare_client(tmp_path):
    """App with no checkpoint at all (model unavailable)."""
    s = Settings(
        app_env="test",
        model_path=tmp_path / "none.pth",
        temp_dir=tmp_path / "tmp",
        metrics_dir=tmp_path / "metrics",
        samples_dir=tmp_path / "nosamples",
        _env_file=None,
    )
    with TestClient(create_app(s), raise_server_exceptions=False) as c:
        time.sleep(0.2)
        yield c


def tif_bytes(
    *,
    count=4,
    height=100,
    width=120,
    dtype="uint16",
    descriptions=None,
    nodata=None,
    crs="EPSG:32633",
    tags=None,
    nodata_rows=10,
    seed=0,
) -> bytes:
    rng = np.random.default_rng(seed)
    data = rng.integers(2000, 40000, (count, height, width)).astype(dtype)
    if nodata_rows:
        data[:, :nodata_rows, :] = 0 if nodata is None else nodata
    profile = {"driver": "GTiff", "height": height, "width": width, "count": count, "dtype": dtype}
    if crs:
        profile.update(crs=crs, transform=from_origin(500000, 4000000, 30, 30))
    if nodata is not None:
        profile["nodata"] = nodata
    with MemoryFile() as mem:
        with mem.open(**profile) as dst:
            dst.write(data)
            if descriptions:
                for i, d in enumerate(descriptions, start=1):
                    dst.set_band_description(i, d)
            if tags:
                dst.update_tags(**tags)
        return mem.read()


def upload(client, data: bytes, name="scene.tif"):
    return client.post("/api/v1/uploads", files={"file": (name, io.BytesIO(data), "image/tiff")})


NAMED = list(BAND_ORDER)
