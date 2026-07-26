"""Bakes the spotted bed and SFX into a cached render. Off by default: the generated bank is synthetic, so
DEMO_MIX has to be asked for."""

from __future__ import annotations

import asyncio
import logging
from pathlib import Path

import audiomix
from cache import RENDERS_DIR
from config import get_settings
from qc_live import _mix_assets

logger = logging.getLogger("studiocast.demomix")

_locks: dict[str, asyncio.Lock] = {}


async def ensure(render: str | None, script: dict | None, timeline: list[dict] | None) -> str | None:
    """Return the name of the mixed render, building it once. Falls back to the dry render."""
    if not render or not script or not get_settings().demo_mix:
        return render
    dry = RENDERS_DIR / render
    if not dry.exists() or not audiomix.available():
        return render
    bed, sfx, sfx_at = _mix_assets(script, timeline)
    if not bed and not sfx:
        return render
    name = f"{Path(render).stem}-mixed.wav"
    out = RENDERS_DIR / name
    lock = _locks.setdefault(name, asyncio.Lock())
    async with lock:
        if out.exists() and out.stat().st_mtime_ns >= dry.stat().st_mtime_ns:
            return name
        mixed = await audiomix.mix(str(dry), str(out), music_bed=bed, sfx=sfx, sfx_at_s=sfx_at)
    if mixed == str(dry):
        logger.warning("could not mix %s; serving the dry render", render)
        return render
    return name
