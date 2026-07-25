import hashlib
import json
import logging
from pathlib import Path

from config import mode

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
    """Load once, reparse only on mtime change. A malformed manifest degrades to empty rather than crashing a
    request.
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


def serving_cache() -> bool:
    """Cached scenes belong to demo mode and only to demo mode. Live never reads a fixture."""
    return mode() == "demo"


def lookup(text: str) -> dict | None:
    if not serving_cache():
        return None
    return load_manifest().get("entries", {}).get(key(text))
