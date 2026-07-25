"""ffmpeg mix + loudness seam — Stage 2/3.

Mixes the dialogue spine with a ducked CC0 music bed and SFX, and measures integrated
LUFS. With no ffmpeg, `mix` returns the dialogue unchanged and `measure_lufs` returns None.

`binary()` is the single resolution point for the whole codebase (`/export` uses it too), and
it exists because a deployed runtime cannot be told to `brew install`. Order:

  1. `FFMPEG_BINARY` / `ffmpeg_binary` in `.env` — an explicit path wins, so an operator can pin
     a specific build. Both are read, because pydantic-settings parses `.env` without ever
     populating `os.environ`, so an env-only lookup would silently ignore the `.env` key.
  2. the system binary on PATH — a developer machine's Homebrew/apt ffmpeg.
  3. `imageio_ffmpeg`'s bundled static build — a pip wheel, so `requirements.txt` alone gives
     Databricks Apps a real ffmpeg with no apt, no image and no root. Verified to carry
     loudnorm, sidechaincompress, amix, aloop and libmp3lame, which is everything we call.

That makes the hosted path full-fidelity rather than degraded, while the degrade-to-WAV
branches stay in place for a runtime where even the wheel is absent.

EVENT-DAY: drop the freesound CC0 beds/SFX into an assets dir and pass their paths; the
filtergraph ducks the bed under speech (sidechaincompress, ~-15 LUFS target per todo).
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import shutil
from functools import lru_cache
from pathlib import Path

logger = logging.getLogger("studiocast.audiomix")


def _override() -> str:
    from config import get_settings

    return os.environ.get("FFMPEG_BINARY") or get_settings().ffmpeg_binary


@lru_cache(maxsize=1)
def binary() -> str | None:
    override = _override()
    if override:
        if Path(override).exists():
            return override
        logger.warning("ffmpeg_binary=%s does not exist; falling through", override)
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None


def source() -> str:
    exe = binary()
    if exe is None:
        return "absent"
    if exe == _override():
        return "pinned"
    return "system" if exe == shutil.which("ffmpeg") else "bundled wheel"


def available() -> bool:
    return binary() is not None


async def _run(*args: str, timeout: float = 180.0) -> tuple[int, bytes]:
    proc = await asyncio.create_subprocess_exec(
        binary(), "-y", *args,
        stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE,
    )
    try:
        _, err = await asyncio.wait_for(proc.communicate(), timeout=timeout)
    except asyncio.TimeoutError:
        proc.kill()
        await proc.wait()
        logger.warning("ffmpeg timed out after %ss", timeout)
        return 124, b"ffmpeg timed out"
    return proc.returncode or 0, err


async def measure_lufs(path: str) -> float | None:
    if not available():
        return None
    code, err = await _run("-i", path, "-af", "loudnorm=print_format=json", "-f", "null", "-")
    text = err.decode(errors="ignore")
    start = text.rfind("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end < start:
        return None
    try:
        return round(float(json.loads(text[start : end + 1])["input_i"]), 1)
    except (json.JSONDecodeError, KeyError, ValueError):
        logger.warning("could not parse loudnorm output")
        return None


async def mix(dialogue_path: str, out_path: str, *, music_bed: str | None = None, sfx: list[str] | None = None) -> str:
    """Dialogue + ducked bed + SFX -> out_path. Falls back to the dialogue itself when
    ffmpeg or the assets are absent (offline demo path)."""
    sfx = [s for s in (sfx or []) if Path(s).exists()]
    bed = music_bed if (music_bed and Path(music_bed).exists()) else None
    if not available() or (not bed and not sfx):
        return dialogue_path

    inputs = ["-i", dialogue_path]
    if bed:
        inputs += ["-i", bed]
    for s in sfx:
        inputs += ["-i", s]

    parts, mixed = [], ["[0:a]"]
    if bed:
        parts.append("[1:a]aloop=loop=-1:size=2e9,[0:a]sidechaincompress=threshold=0.03:ratio=8:release=300[bed]")
        mixed.append("[bed]")
    for i in range(len(sfx)):
        mixed.append(f"[{(2 if bed else 1) + i}:a]")
    graph = (";".join(parts) + ";" if parts else "") + "".join(mixed) + f"amix=inputs={len(mixed)}:duration=first:normalize=0[out]"

    code, err = await _run(*inputs, "-filter_complex", graph, "-map", "[out]", "-ac", "1", "-ar", "16000", out_path)
    if code != 0:
        logger.warning("ffmpeg mix failed (%s): %s", code, err.decode(errors="ignore")[:200])
        return dialogue_path
    return out_path
