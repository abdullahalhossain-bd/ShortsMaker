import json
from pathlib import Path

from fastapi.testclient import TestClient

from autoshorts.api import routes
from autoshorts.api.app import app
from autoshorts.api.security import HEADER, token
from autoshorts.config import paths
from autoshorts.media import Probe


def _client() -> TestClient:
    return TestClient(app, base_url="http://localhost:3000", headers={HEADER: token()})


def _options(**overrides) -> str:
    values = {"url": "", "attest": True}
    values.update(overrides)
    return json.dumps(values)


def test_upload_is_saved_and_queued_for_the_existing_pipeline(monkeypatch):
    monkeypatch.setattr(
        routes, "probe",
        lambda _: Probe(duration=60, width=1280, height=720, fps=30, has_audio=True, vcodec="h264", acodec="aac"),
    )
    response = _client().post(
        "/api/quick/upload",
        files={"file": ("../../My Video.MP4", b"video-data", "video/mp4")},
        data={"options": _options()},
    )

    assert response.status_code == 200
    video = response.json()["video"]
    stored = Path(video["file_path"])
    assert video["status"] == "queued"
    assert video["title"] == "My Video"
    assert stored.parent == paths().library / "uploads"
    assert stored.is_file() and stored.read_bytes() == b"video-data"


def test_upload_rejects_unsupported_extensions_and_oversized_files(monkeypatch):
    client = _client()
    options = _options()
    unsupported = client.post(
        "/api/quick/upload", files={"file": ("clip.avi", b"video", "video/x-msvideo")},
        data={"options": options},
    )
    assert unsupported.status_code == 400
    assert "MP4, MOV, MKV, or WEBM" in unsupported.json()["detail"]

    monkeypatch.setenv("AUTOSHORTS_MAX_UPLOAD_SIZE_MB", "1")
    oversized = client.post(
        "/api/quick/upload", files={"file": ("clip.mp4", b"x" * (1024 * 1024 + 1), "video/mp4")},
        data={"options": options},
    )
    assert oversized.status_code == 413
    assert "1 MB upload limit" in oversized.json()["detail"]


def test_upload_config_reports_the_configured_limit(monkeypatch):
    monkeypatch.setenv("AUTOSHORTS_MAX_UPLOAD_SIZE_MB", "5")
    response = _client().get("/api/upload-config")

    assert response.status_code == 200
    assert response.json() == {
        "max_size_bytes": 5 * 1024 * 1024,
        "extensions": [".mkv", ".mov", ".mp4", ".webm"],
    }
