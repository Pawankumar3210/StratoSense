import asyncio
import json
import os
import time

import pytest
from app.api.deps import prediction_slot
from app.config import Settings
from app.main import create_app
from app.services.model_service import ModelService
from app.utils.errors import ApiProblem
from app.utils.file_manager import TempStore, is_valid_id
from app.utils.validation import looks_like_tiff, safe_filename, suggest_band_map
from fastapi.testclient import TestClient

from ml.checkpoint import sha256_file
from tests.conftest import make_settings, wait_ready


# ---- temp storage ------------------------------------------------------------------------
def test_store_expiry_cleanup_and_eviction(tmp_path):
    store = TempStore(tmp_path / "s", ttl_seconds=60, max_entries=3)
    eid, path = store.create("analysis")
    assert store.get("analysis", eid) == path
    old = time.time() - 120
    os.utime(path, (old, old))
    assert store.get("analysis", eid) is None and not path.exists()  # expired on access

    _, p2 = store.create("upload")
    os.utime(p2, (old, old))
    assert store.cleanup_expired() == 1 and store.count() == 0

    paths = []
    for _ in range(5):
        _, p = store.create("analysis")
        os.utime(p, (time.time() - len(paths), time.time() - len(paths)))
        paths.append(p)
    assert store.count() <= 3  # bounded: oldest evicted


def test_store_rejects_unsafe_ids_and_clears_leftovers(tmp_path):
    root = tmp_path / "s"
    root.mkdir(parents=True)
    (root / "leftover").mkdir()
    store = TempStore(root, 60, 5)
    assert not (root / "leftover").exists()  # previous-run files removed at startup
    for bad in ["../x", "a" * 31, "G" * 32, "", "a" * 33]:
        assert not is_valid_id(bad) and store.get("analysis", bad) is None


def test_validation_helpers():
    assert safe_filename("../../etc/passwd.tif") == "passwd.tif"
    assert safe_filename("my scene (1).TIF") == "my_scene__1_.TIF"
    assert safe_filename(None) == "upload.tif" and safe_filename("///") == "upload.tif"
    assert (
        looks_like_tiff(b"II*\x00abc")
        and looks_like_tiff(b"MM\x00*")
        and not looks_like_tiff(b"GIF8")
    )
    assert suggest_band_map(["Red", "Green", "Blue", "NIR"]) == [1, 2, 3, 4]
    assert suggest_band_map(["SR_B2", "SR_B3", "SR_B4", "SR_B5"]) == [3, 2, 1, 4]
    assert suggest_band_map(["B4", "B4", "B2", "B5"]) is None  # ambiguous
    assert suggest_band_map([None, None, None, None]) is None
    assert suggest_band_map(["red", "green", "blue"]) is None  # NIR missing


# ---- model service: checksum and artifact download ----------------------------------------
def test_checksum_mismatch_blocks_model(tmp_path, checkpoint_path, samples_dir):
    s = make_settings(tmp_path, checkpoint_path, samples_dir, model_sha256="0" * 64)
    svc = ModelService(s)
    svc.load()
    assert svc.status.state == "failed" and "checksum" in svc.status.reason.lower()
    with pytest.raises(ApiProblem) as exc:
        svc.require()
    assert exc.value.status_code == 503


def test_matching_checksum_loads(tmp_path, checkpoint_path, samples_dir):
    s = make_settings(
        tmp_path, checkpoint_path, samples_dir, model_sha256=sha256_file(checkpoint_path)
    )
    svc = ModelService(s)
    svc.load()
    assert svc.status.ready and svc.require().model_version == "test-untrained"


def test_model_downloaded_from_artifact_url_and_verified(tmp_path, checkpoint_path, samples_dir):
    target = tmp_path / "dl" / "model.pth"
    s = make_settings(
        tmp_path,
        target,
        samples_dir,
        model_artifact_url=checkpoint_path.as_uri(),
        model_sha256=sha256_file(checkpoint_path),
    )
    svc = ModelService(s)
    svc.load()
    assert svc.status.ready and target.is_file() and not target.with_suffix(".pth.part").exists()


def test_download_with_wrong_checksum_is_rejected_and_discarded(
    tmp_path, checkpoint_path, samples_dir
):
    target = tmp_path / "dl" / "model.pth"
    s = make_settings(
        tmp_path,
        target,
        samples_dir,
        model_artifact_url=checkpoint_path.as_uri(),
        model_sha256="1" * 64,
    )
    svc = ModelService(s)
    svc.load()
    assert svc.status.state == "failed" and "integrity" in svc.status.reason
    assert not target.exists() and not list(target.parent.glob("*.part"))


def test_download_requires_a_checksum(tmp_path, checkpoint_path, samples_dir):
    s = make_settings(
        tmp_path, tmp_path / "m.pth", samples_dir, model_artifact_url=checkpoint_path.as_uri()
    )
    svc = ModelService(s)
    svc.load()
    assert svc.status.state == "failed" and "MODEL_SHA256" in svc.status.reason


def test_non_four_band_checkpoint_is_refused(tmp_path, samples_dir):
    from ml.checkpoint import save_checkpoint
    from ml.model import UNet
    from tests.conftest import STATS

    path = tmp_path / "rgb.pth"
    save_checkpoint(
        path,
        UNet(in_channels=3, encoder_filters=(4, 8, 16, 32), bottleneck_filters=64),
        stats=STATS,
        training_config={},
        best_val_score=None,
        threshold=0.5,
        model_version="rgb",
        dataset={},
        input_bands=("red", "green", "blue"),
    )
    svc = ModelService(make_settings(tmp_path, path, samples_dir))
    svc.load()
    assert svc.status.state == "failed" and "four-band" in svc.status.reason


# ---- performance endpoint -----------------------------------------------------------------
def test_performance_unavailable_until_real_artifacts_exist(client):
    b = client.get("/api/v1/performance").json()
    assert b["available"] is False and b["metrics"] is None and b["figures"] == []
    assert "not been evaluated" in b["reason"]


def test_performance_serves_saved_artifacts_only(settings, tmp_path):
    mdir = settings.resolved_metrics_dir
    mdir.mkdir(parents=True, exist_ok=True)
    (mdir / "metrics.json").write_text(
        json.dumps({"valid_pixels": {"scene_average": {"iou": 0.5}}})
    )
    (mdir / "training_history.json").write_text(json.dumps([{"epoch": 1, "train_loss": 1.0}]))
    (mdir / "training_loss.png").write_bytes(b"\x89PNG fake")
    (mdir / "secret.png").write_bytes(b"x")
    with TestClient(create_app(settings)) as c:
        b = c.get("/api/v1/performance").json()
        assert b["available"] and b["metrics"]["valid_pixels"]["scene_average"]["iou"] == 0.5
        assert b["history"][0]["epoch"] == 1
        assert [f["name"] for f in b["figures"]] == ["training_loss.png"]
        assert c.get(b["figures"][0]["url"]).status_code == 200
        for name in ("secret.png", "..%2Fmetrics.json", "validation_loss.png"):
            assert c.get(f"/api/v1/performance/figures/{name}").status_code == 404


# ---- concurrency guard ---------------------------------------------------------------------
def test_prediction_slot_times_out_with_503_when_busy():
    class _App:
        pass

    class _Req:
        app = _App()

    async def scenario():
        _Req.app.state = _App()
        _Req.app.state.predict_semaphore = asyncio.Semaphore(1)
        s = Settings(queue_timeout_seconds=0, _env_file=None)
        async with prediction_slot(_Req, s):
            with pytest.raises(ApiProblem) as exc:
                async with prediction_slot(_Req, s):
                    pass
            assert exc.value.status_code == 503
        async with prediction_slot(_Req, s):  # released afterwards
            pass

    asyncio.run(scenario())


def test_wait_ready_helper_sanity(client):
    wait_ready(client)
