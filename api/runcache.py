"""Remembers a finished live stage so re-running the same chapter costs nothing. Demo has the fixtures already."""

from __future__ import annotations

import hashlib
import json
import logging
import time
from pathlib import Path

from cache import CACHE_DIR, normalize

logger = logging.getLogger("studiocast.runcache")

DIR = CACHE_DIR / "runs"
TTL_S = 7 * 24 * 3600
MAX_ENTRIES = 200

VERSION = 2
"""Bump when a stage's report gains, loses or re-measures a field.

Without it a report written by older code replays into newer code for the whole TTL, and the bug you
just fixed keeps being served. That is how a run came back carrying no loudness reading long after
ffmpeg resolved: the entry predated the fix and the key had no way to say so.
"""


def fingerprint(script: dict | None) -> str:
    """What the render would be made of, so a re-directed scene is not answered with the old QC report."""
    if not script:
        return ""
    payload = [
        [c.get("name"), c.get("voice_id")] for c in script.get("characters") or []
    ] + [
        [ln.get("id"), ln.get("text"), ln.get("emotion")] for ln in script.get("lines") or []
    ]
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()[:16]


def _path(stage: str, text: str, extra: str) -> Path:
    digest = hashlib.sha256(f"v{VERSION}|{normalize(text)}|{extra}".encode()).hexdigest()[:32]
    return DIR / f"{stage}-v{VERSION}-{digest}.json"


def get(stage: str, text: str, extra: str = "") -> tuple[dict, float] | None:
    path = _path(stage, text, extra)
    if not path.exists():
        return None
    try:
        stored = json.loads(path.read_text())
    except (json.JSONDecodeError, OSError):
        return None
    age = time.time() - stored.get("at", 0)
    if age > TTL_S:
        path.unlink(missing_ok=True)
        return None
    return stored["result"], age


def put(stage: str, text: str, result: dict, extra: str = "") -> None:
    try:
        DIR.mkdir(parents=True, exist_ok=True)
        _path(stage, text, extra).write_text(json.dumps({"at": time.time(), "result": result}))
        _trim()
    except OSError:
        logger.warning("could not write the run cache for stage %s", stage)


def _trim() -> None:
    for superseded in DIR.glob("*.json"):
        if f"-v{VERSION}-" not in superseded.name:
            superseded.unlink(missing_ok=True)
    files = sorted(DIR.glob("*.json"), key=lambda p: p.stat().st_mtime)
    for stale in files[:-MAX_ENTRIES]:
        stale.unlink(missing_ok=True)


def clear() -> int:
    files = list(DIR.glob("*.json")) if DIR.exists() else []
    for f in files:
        f.unlink(missing_ok=True)
    return len(files)


def age_label(age_s: float) -> str:
    if age_s < 90:
        return "moments ago"
    if age_s < 5400:
        return f"{round(age_s / 60)} minutes ago"
    if age_s < 172800:
        return f"{round(age_s / 3600)} hours ago"
    return f"{round(age_s / 86400)} days ago"
