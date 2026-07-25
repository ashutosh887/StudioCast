import hashlib
import json
import logging
from pathlib import Path

logger = logging.getLogger("studiocast.cache")

BASE = Path(__file__).resolve().parent
CACHE_DIR = BASE / "cache"
RENDERS_DIR = CACHE_DIR / "renders"
MANIFEST = CACHE_DIR / "manifest.json"

_EMPTY = {"version": 1, "entries": {}}
_cache: dict | None = None
_cache_mtime: float | None = None


def normalize(text: str) -> str:
    return " ".join(text.split()).lower()


def key(text: str) -> str:
    return hashlib.sha256(normalize(text).encode()).hexdigest()


def load_manifest() -> dict:
    """Load once and reuse; reparse only when the file's mtime changes.

    A malformed manifest never crashes a request — it degrades to empty so the
    pipeline falls back to the generic (offline) path instead of hanging a stage.
    """
    global _cache, _cache_mtime
    if not MANIFEST.exists():
        return _EMPTY
    mtime = MANIFEST.stat().st_mtime
    if _cache is None or mtime != _cache_mtime:
        try:
            _cache = json.loads(MANIFEST.read_text())
            _cache_mtime = mtime
        except (json.JSONDecodeError, OSError):
            logger.exception("manifest.json is unreadable; serving empty manifest")
            return _EMPTY
    return _cache


def lookup(text: str) -> dict | None:
    return load_manifest().get("entries", {}).get(key(text))
