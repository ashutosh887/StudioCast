import hashlib
import json
import logging
from pathlib import Path

from config import get_settings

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
    """Whether cached scenes may answer a paste at all.

    The cache is a fallback, not a first choice. It used to be consulted before any live check, so a
    configured key still returned the fixture and every stage rendered the same two characters.
    """
    settings = get_settings()
    return settings.demo_mode or not settings.openai_api_key


def lookup(text: str) -> dict | None:
    if not serving_cache():
        return None
    return load_manifest().get("entries", {}).get(key(text))
