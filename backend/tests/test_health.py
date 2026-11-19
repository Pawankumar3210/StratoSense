import pytest
from app import __version__
from app.config import Settings
from app.main import create_app
from fastapi.testclient import TestClient


def test_health_ok(client):
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    assert r.json() == {
        "status": "ok",
        "service": "stratosense-api",
        "version": __version__,
        "environment": "test",
    }


def test_ready_reports_loaded_model(client):
    r = client.get("/api/v1/ready")
    assert r.status_code == 200
    body = r.json()
    assert body["ready"] and body["state"] == "ready" and body["model_loaded"]
    assert body["model_version"] == "test-untrained" and body["device"] == "cpu"


def test_ready_is_503_and_honest_when_no_checkpoint(bare_client):
    r = bare_client.get("/api/v1/ready")
    assert r.status_code == 503
    body = r.json()
    assert body["ready"] is False and body["model_loaded"] is False
    assert body["state"] == "unavailable" and "No model checkpoint found" in body["reason"]
    assert bare_client.get("/api/v1/health").status_code == 200  # liveness is independent


def test_prediction_endpoints_refuse_without_a_model(bare_client):
    r = bare_client.post("/api/v1/predict/sample", json={"sample_id": "sample-01"})
    assert r.status_code == 503 and "No model checkpoint" in r.json()["detail"]
    assert bare_client.get("/api/v1/model/info").status_code == 503


def test_corrupt_checkpoint_is_reported_failed_never_ready(tmp_path):
    bad = tmp_path / "bad.pth"
    bad.write_bytes(b"not a model")
    s = Settings(app_env="test", model_path=bad, temp_dir=tmp_path / "t", _env_file=None)
    app = create_app(s)
    app.state.models.load()
    st = app.state.models.status
    assert st.state == "failed" and not st.ready
    assert str(tmp_path) not in (st.reason or "")  # no server paths leaked
    assert TestClient(app).get("/api/v1/ready").status_code == 503


def test_cors_allows_configured_origin_only(client):
    ok = client.get("/api/v1/health", headers={"Origin": "http://localhost:5173"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    bad = client.get("/api/v1/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in bad.headers


def test_unknown_route_is_404(client):
    assert client.get("/api/v1/nope").status_code == 404


def test_unhandled_errors_do_not_leak_tracebacks(settings):
    app = create_app(settings)

    @app.get("/boom")
    def boom():
        raise RuntimeError("secret internal detail")

    r = TestClient(app, raise_server_exceptions=False).get("/boom")
    assert r.status_code == 500 and r.json() == {"detail": "Internal server error."}
    assert "secret" not in r.text


def test_settings_parsing_and_validation():
    s = Settings(cors_origins=" https://a.app/ , http://localhost:5173 ", _env_file=None)
    assert s.cors_origin_list == ["https://a.app", "http://localhost:5173"]
    with pytest.raises(ValueError):
        Settings(app_env="production", cors_origins="*", _env_file=None)
    with pytest.raises(ValueError):
        Settings(app_env="production", cors_origins="", _env_file=None)
    with pytest.raises(ValueError):
        Settings(max_upload_mb=0, _env_file=None)
    assert Settings(max_upload_mb=7, _env_file=None).max_upload_bytes == 7 * 1024 * 1024
    assert Settings(_env_file=None).resolved_model_path.is_absolute()
