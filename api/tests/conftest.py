import json
import os
import tempfile

os.environ["SQLITE_PATH"] = tempfile.mktemp(suffix=".db")
os.environ["DB_BACKEND"] = "sqlite"
os.environ["EXPORT_DIR"] = tempfile.mkdtemp(prefix="sc-exports-")

os.environ["DEMO_PACE_SCALE"] = "0"
os.environ["OPENAI_API_KEY"] = ""
os.environ["ELEVENLABS_API_KEY"] = ""
os.environ["SARVAM_API_KEY"] = ""
os.environ["CLERK_JWT_ISSUER"] = ""

import pytest
from fastapi.testclient import TestClient

import main

HERO = (
    "Holmes, I am at my wit's end. My sister died in the night, and her last "
    "words were of a speckled band. I dare not stay in that house another evening."
)

OVERRULE = (
    "It is a little off the beaten track, is it not? Mr. Merryweather was waiting for us "
    "at the corner, and we went down together into the cellar beneath the shop. Holmes "
    "tapped the flagstones and listened, and said nothing at all for a long minute. Then "
    "the lantern died, and somewhere below us a stone shifted."
)


@pytest.fixture
def client(tmp_path, monkeypatch):
    import config
    import db

    monkeypatch.setenv("SQLITE_PATH", str(tmp_path / "studiocast.db"))
    config.get_settings.cache_clear()
    db.get_db.cache_clear()
    with TestClient(main.app) as c:
        yield c


def go_live(monkeypatch):
    """Flip the process into live mode the way production does: MODE=live plus a key. There is no third mode."""
    import config

    monkeypatch.setattr(config.get_settings(), "mode", "live")
    monkeypatch.setattr(config.get_settings(), "openai_api_key", "test-key")


def run_stage(client, stage, body, allow_error=False):
    """Start a stage and drain its SSE stream. Returns (events, result)."""
    resp = client.post(f"/{stage}", json=body)
    assert resp.status_code == 200, resp.text
    job_id = resp.json()["job_id"]
    events = []
    result = None
    ev = None
    with client.stream("GET", f"/jobs/{job_id}/stream") as r:
        assert r.status_code == 200
        for line in r.iter_lines():
            if line.startswith("event:"):
                ev = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                payload = json.loads(line[5:])
                if ev == "error" and not allow_error:
                    raise AssertionError(f"stream error: {payload}")
                if ev in ("result", "error"):
                    result = payload
                events.append((ev, payload))
    return events, result
