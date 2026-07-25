import json
import os
import tempfile

os.environ["SQLITE_PATH"] = tempfile.mktemp(suffix=".db")
os.environ["DB_BACKEND"] = "sqlite"
os.environ["EXPORT_DIR"] = tempfile.mkdtemp(prefix="sc-exports-")

# Blank the credentials the repo's own .env may hold. Env vars outrank the dotenv file, so this
# pins every test to the offline path CI runs, instead of billing real APIs and asserting against
# whatever a live model happened to answer. A test that wants a live seam fakes it explicitly. The
# Clerk issuer goes with them: set, it sends every token check to a live JWKS.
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

# The second cached scene. Its flagged line sits on a transitional beat instead of the
# cliffhanger, so the Producer overrules the rule's hold — the contrast with HERO is the
# demo moment, and it must stay derived from the beats rather than baked into the fixture.
OVERRULE = (
    "It is a little off the beaten track, is it not? Mr. Merryweather was waiting for us "
    "at the corner, and we went down together into the cellar beneath the shop. Holmes "
    "tapped the flagstones and listened, and said nothing at all for a long minute. Then "
    "the lantern died, and somewhere below us a stone shifted."
)


@pytest.fixture
def client(tmp_path, monkeypatch):
    # A unique SQLite file per test. TestClient runs each test on a fresh event
    # loop, and the loop-keyed backend connection from a prior test lingers
    # holding a WAL lock; pointing each test at its own file keeps tests hermetic
    # (production runs a single loop, so it never churns connections this way).
    import config
    import db

    monkeypatch.setenv("SQLITE_PATH", str(tmp_path / "studiocast.db"))
    config.get_settings.cache_clear()
    db.get_db.cache_clear()
    with TestClient(main.app) as c:
        yield c


def run_stage(client, stage, body):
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
                if ev == "error":
                    raise AssertionError(f"stream error: {payload}")
                if ev == "result":
                    result = payload
                events.append((ev, payload))
    return events, result
