import csv
import io

import numpy as np
import pytest
from PIL import Image

from tests.conftest import NAMED, tif_bytes, upload


def png(resp) -> Image.Image:
    assert resp.status_code == 200 and resp.headers["content-type"] == "image/png"
    return Image.open(io.BytesIO(resp.content))


def analyze_upload(client, data=None, **kw):
    up = upload(client, data or tif_bytes(descriptions=NAMED, **kw)).json()
    body = {"upload_id": up["upload_id"], "band_map": up["suggested_band_map"]}
    return client.post("/api/v1/predict", json=body)


# ---- model info / samples ------------------------------------------------------------------
def test_model_info(client):
    r = client.get("/api/v1/model/info")
    assert r.status_code == 200
    b = r.json()
    assert b["input_bands"] == NAMED and b["input_size"] == 384 and b["threshold"] == 0.5
    assert b["architecture"]["name"] == "UNet" and b["model_version"] == "test-untrained"


def test_samples_listing_assets_and_unknown_ids(client):
    samples = client.get("/api/v1/samples").json()
    assert len(samples) >= 1
    s = samples[0]
    assert s["satellite"] == "Landsat 8" and s["bands"] == NAMED and s["width"] == 384
    assert png(client.get(s["preview_url"])).size == (384, 384)
    assert png(client.get(s["ground_truth_url"])).mode == "L"
    for bad in ["nope", "..%2Fmanifest", "sample-99"]:
        assert client.get(f"/api/v1/samples/{bad}/preview").status_code == 404
    assert client.get(f"/api/v1/samples/{s['id']}/secret").status_code == 404


def test_samples_empty_without_manifest(bare_client):
    assert bare_client.get("/api/v1/samples").json() == []


# ---- predict sample + threshold + images ----------------------------------------------------
def test_predict_sample_and_threshold_recompute(client):
    sid = client.get("/api/v1/samples").json()[0]["id"]
    r = client.post("/api/v1/predict/sample", json={"sample_id": sid})
    assert r.status_code == 200
    a = r.json()
    cov = a["coverage"]
    assert a["source"] == "sample" and a["sensor"] == "Landsat 8" and a["has_ground_truth"]
    assert cov["cloud_pixels"] + (cov["valid_pixels"] - cov["cloud_pixels"]) == cov["valid_pixels"]
    assert abs(cov["cloud_percent"] + cov["clear_percent"] - 100) < 1e-9
    assert a["threshold"] == a["default_threshold"] == 0.5 and a["processing_time_seconds"] >= 0
    assert set(a["image_urls"]) >= {
        "rgb",
        "mask",
        "cloud_layer",
        "probability",
        "overlay",
        "ground_truth",
    }

    low = client.get(f"/api/v1/analyses/{a['analysis_id']}", params={"threshold": 0.01}).json()
    high = client.get(f"/api/v1/analyses/{a['analysis_id']}", params={"threshold": 0.99}).json()
    assert (
        low["coverage"]["cloud_pixels"] >= cov["cloud_pixels"] >= high["coverage"]["cloud_pixels"]
    )
    assert low["coverage"]["valid_pixels"] == high["coverage"]["valid_pixels"]  # nodata unaffected
    assert low["threshold"] == 0.01


def test_threshold_validation(client):
    a = analyze_upload(client).json()
    for bad in (0, 1, -0.2, 1.5):
        r = client.get(f"/api/v1/analyses/{a['analysis_id']}", params={"threshold": bad})
        assert r.status_code == 422


def test_rendered_images_are_consistent_with_threshold_and_nodata(client):
    a = analyze_upload(client, height=100, width=120, nodata_rows=10).json()
    base = f"/api/v1/analyses/{a['analysis_id']}/images"
    cov = a["coverage"]
    assert cov["valid_pixels"] == 90 * 120  # the 10 zero rows are excluded
    for kind in ("rgb", "mask", "cloud_layer", "probability", "overlay"):
        assert png(client.get(f"{base}/{kind}")).size == (120, 100)
    assert client.get(f"{base}/ground_truth").status_code == 404  # uploads have no reference

    mask = np.array(png(client.get(f"{base}/mask", params={"threshold": 0.5})))
    assert mask.shape == (100, 120, 4)
    assert (mask[:10, :, 3] == 0).all()  # nodata transparent
    white = (mask[..., :3] == 255).all(axis=-1) & (mask[..., 3] == 255)
    black = (mask[..., :3] == 0).all(axis=-1) & (mask[..., 3] == 255)
    assert white.sum() == cov["cloud_pixels"] and white.sum() + black.sum() == cov["valid_pixels"]

    prob = np.array(png(client.get(f"{base}/probability")))
    assert prob.shape == (100, 120) and (prob[:10] == 0).all()
    assert client.get(f"{base}/bogus").status_code == 404
    assert client.get("/api/v1/analyses/" + "0" * 32).status_code == 404
    assert client.get("/api/v1/analyses/../etc/passwd").status_code == 404


def test_large_image_is_tiled_without_error(client):
    a = analyze_upload(client, height=420, width=460, nodata_rows=0)
    assert a.status_code == 200 and a.json()["coverage"]["valid_pixels"] == 420 * 460


# ---- upload / validation -------------------------------------------------------------------
def test_upload_metadata_identifies_bands(client):
    r = upload(client, tif_bytes(descriptions=NAMED, tags={"SPACECRAFT_ID": "LANDSAT_8"}))
    b = r.json()
    assert r.status_code == 200 and b["suggested_band_map"] == [1, 2, 3, 4]
    assert b["band_map_source"] == "metadata" and b["sensor"] == "LANDSAT_8"
    assert b["crs"] == "EPSG:32633" and b["pixel_size"] == [30.0, 30.0] and b["band_order"] == NAMED
    assert (b["width"], b["height"], b["band_count"]) == (120, 100, 4)


def test_upload_with_reordered_landsat_band_names(client):
    b = upload(client, tif_bytes(count=5, descriptions=["B1", "B2", "B3", "B4", "B5"])).json()
    assert b["suggested_band_map"] == [4, 3, 2, 5] and b["band_map_source"] == "metadata"


def test_unidentified_bands_require_explicit_confirmation(client):
    up = upload(client, tif_bytes()).json()
    assert up["band_map_source"] == "unspecified" and up["suggested_band_map"] is None
    assert up["sensor"] is None
    body = {"upload_id": up["upload_id"], "band_map": [1, 2, 3, 4]}
    r = client.post("/api/v1/predict", json=body)
    assert r.status_code == 422 and "does not identify its bands" in r.json()["detail"]
    ok = client.post("/api/v1/predict", json={**body, "confirm_band_order": True})
    assert ok.status_code == 200 and ok.json()["sensor"] is None  # never assumed to be Landsat 8


def test_band_preview(client):
    up = upload(client, tif_bytes()).json()
    rgb = png(client.get(f"/api/v1/uploads/{up['upload_id']}/preview", params={"bands": "1,2,3"}))
    gray = png(client.get(f"/api/v1/uploads/{up['upload_id']}/preview", params={"bands": "4"}))
    assert rgb.mode == "RGB" and gray.mode == "L" and rgb.size == (120, 100)
    for bad in ("1,2", "a,b,c", "1,2,9"):
        assert (
            client.get(
                f"/api/v1/uploads/{up['upload_id']}/preview", params={"bands": bad}
            ).status_code
            == 422
        )
    assert client.get("/api/v1/uploads/" + "f" * 32 + "/preview").status_code == 404


@pytest.mark.parametrize(
    ("band_map", "text"),
    [
        ([1, 1, 2, 3], "different bands"),
        ([1, 2, 3, 9], "between 1 and"),
        ([0, 1, 2, 3], "between 1 and"),
    ],
)
def test_invalid_band_maps_rejected(client, band_map, text):
    up = upload(client, tif_bytes(descriptions=NAMED)).json()
    r = client.post("/api/v1/predict", json={"upload_id": up["upload_id"], "band_map": band_map})
    assert r.status_code == 422 and text in r.json()["detail"]


def test_wrong_inputs_are_rejected_with_clear_messages(client):
    r = upload(client, tif_bytes(count=3))
    assert (
        r.status_code == 422 and "four bands" in r.json()["detail"] and "RGB" in r.json()["detail"]
    )
    up = upload(
        client, tif_bytes(dtype="float32", descriptions=NAMED)
    ).json()  # accepted for inspection...
    r = client.post(
        "/api/v1/predict", json={"upload_id": up["upload_id"], "band_map": [1, 2, 3, 4]}
    )
    assert r.status_code == 422 and "uint16" in r.json()["detail"]  # ...rejected before inference
    assert upload(client, tif_bytes(height=8, width=8)).status_code == 422
    assert upload(client, b"").status_code == 422
    assert upload(client, b"GIF89a not a tiff at all").status_code == 415
    assert upload(client, tif_bytes(), name="scene.png").status_code == 415
    assert upload(client, tif_bytes(), name="../../evil.tif").status_code == 200  # name sanitized


def test_all_zero_image_rejected(client):
    up = upload(client, tif_bytes(descriptions=NAMED, nodata_rows=100)).json()
    r = client.post(
        "/api/v1/predict", json={"upload_id": up["upload_id"], "band_map": [1, 2, 3, 4]}
    )
    assert r.status_code == 422 and "no valid" in r.json()["detail"]


def test_declared_nonzero_nodata_is_excluded(client):
    data = tif_bytes(descriptions=NAMED, nodata=65535, nodata_rows=10)
    r = analyze_upload(client, data)
    assert r.status_code == 200 and r.json()["coverage"]["valid_pixels"] == 90 * 120
    assert r.json()["nodata"] == 65535


def test_size_limits(tmp_path, checkpoint_path, samples_dir):
    from app.main import create_app
    from fastapi.testclient import TestClient

    from tests.conftest import make_settings, wait_ready

    s = make_settings(
        tmp_path, checkpoint_path, samples_dir, max_upload_mb=1, max_image_pixels=10_000
    )
    with TestClient(create_app(s), raise_server_exceptions=False) as c:
        wait_ready(c)
        big = upload(c, b"II*\x00" + b"\x00" * (2 * 1024 * 1024))
        assert big.status_code == 413 and "1 MB" in big.json()["detail"]
        many = upload(c, tif_bytes(height=200, width=200))
        assert many.status_code == 413 and "pixels" in many.json()["detail"]
        assert upload(c, tif_bytes(height=50, width=50)).status_code == 200


def test_upload_is_deleted_after_analysis(client):
    up = upload(client, tif_bytes(descriptions=NAMED)).json()
    body = {"upload_id": up["upload_id"], "band_map": [1, 2, 3, 4]}
    assert client.post("/api/v1/predict", json=body).status_code == 200
    assert client.post("/api/v1/predict", json=body).status_code == 404  # not retained


def test_predict_unknown_upload_and_bad_body(client):
    assert (
        client.post(
            "/api/v1/predict", json={"upload_id": "a" * 32, "band_map": [1, 2, 3, 4]}
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/v1/predict", json={"upload_id": "short", "band_map": [1, 2, 3, 4]}
        ).status_code
        == 422
    )
    assert client.post("/api/v1/predict/sample", json={"sample_id": "nope"}).status_code == 404


# ---- exports -----------------------------------------------------------------------------------
def test_all_exports_work_and_match_the_analysis(client):
    a = analyze_upload(
        client, tif_bytes(descriptions=NAMED, tags={"SPACECRAFT_ID": "LANDSAT_8"})
    ).json()
    aid, base = a["analysis_id"], f"/api/v1/exports/{a['analysis_id']}"
    cov = a["coverage"]

    m = client.get(f"{base}/mask")
    assert m.status_code == 200 and "attachment" in m.headers["content-disposition"]
    assert png(m).size == (120, 100) and aid[:8] in m.headers["content-disposition"]
    assert png(client.get(f"{base}/probability")).mode == "L"
    comp = png(client.get(f"{base}/comparison"))
    assert comp.width == 120 * 3 + 8 and comp.height == 100 + 28  # native resolution, no resampling

    rep = client.get(f"{base}/report_json").json()
    assert rep["analysis_id"] == aid and rep["input_filename"] == "scene.tif"
    assert (rep["input_width"], rep["input_height"]) == (120, 100)
    assert rep["cloud_pixels"] == cov["cloud_pixels"] and rep["valid_pixels"] == cov["valid_pixels"]
    assert abs(rep["cloud_coverage_percent"] - cov["cloud_percent"]) < 1e-3
    assert rep["model_version"] == "test-untrained" and rep["threshold"] == 0.5
    assert rep["input_sensor"] == "LANDSAT_8" and "not ground truth" in rep["notes"]

    rows = list(csv.DictReader(io.StringIO(client.get(f"{base}/report_csv").text)))
    assert (
        len(rows) == 1
        and rows[0]["analysis_id"] == aid
        and int(rows[0]["cloud_pixels"]) == cov["cloud_pixels"]
    )


def test_exports_follow_the_selected_threshold_and_unknown_sensor(client):
    a = analyze_upload(client).json()
    base = f"/api/v1/exports/{a['analysis_id']}"
    lo = client.get(f"{base}/report_json", params={"threshold": 0.01}).json()
    hi = client.get(f"{base}/report_json", params={"threshold": 0.99}).json()
    assert lo["threshold"] == 0.01 and lo["cloud_pixels"] >= hi["cloud_pixels"]
    assert lo["input_sensor"] == "unknown"  # unidentified sensor is never assumed
    mask_hi = np.array(png(client.get(f"{base}/mask", params={"threshold": 0.99})))
    assert ((mask_hi[..., :3] == 255).all(axis=-1) & (mask_hi[..., 3] == 255)).sum() == hi[
        "cloud_pixels"
    ]


def test_export_errors(client):
    a = analyze_upload(client).json()
    assert client.get(f"/api/v1/exports/{a['analysis_id']}/exe").status_code == 404
    assert client.get("/api/v1/exports/" + "b" * 32 + "/mask").status_code == 404
    assert (
        client.get(f"/api/v1/exports/{a['analysis_id']}/mask", params={"threshold": 2}).status_code
        == 422
    )


# ---- integration: input -> preprocessing -> U-Net -> segmentation -> coverage -> export --------
def test_full_workflow_matches_direct_library_call(client, checkpoint_path):
    from rasterio.io import MemoryFile

    from ml.checkpoint import load_checkpoint
    from ml.inference import run_inference
    from ml.metrics import cloud_coverage

    data = tif_bytes(descriptions=NAMED, height=150, width=170)
    with MemoryFile(data) as mem, mem.open() as src:
        raw = src.read()
    expected = run_inference(load_checkpoint(checkpoint_path), raw)
    pred = (
        np.rint(expected.probability * 65535).astype(np.uint16) >= round(0.5 * 65535)
    ) & expected.valid
    want = cloud_coverage(pred, expected.valid)

    a = analyze_upload(client, data).json()
    assert a["coverage"]["valid_pixels"] == want["valid_pixels"]
    assert a["coverage"]["cloud_pixels"] == want["cloud_pixels"]
    rep = client.get(f"/api/v1/exports/{a['analysis_id']}/report_json").json()
    assert rep["cloud_pixels"] == want["cloud_pixels"]
