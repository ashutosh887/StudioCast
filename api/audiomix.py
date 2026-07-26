"""ffmpeg mix and loudness seam. `binary()` is the only ffmpeg resolution point in the codebase."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import shutil
from functools import lru_cache
from pathlib import Path

logger = logging.getLogger("studiocast.audiomix")

BED_GAIN = 0.22
SFX_GAIN = 0.3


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


async def mix(
    dialogue_path: str,
    out_path: str,
    *,
    music_bed: str | None = None,
    sfx: list[str] | None = None,
    sfx_at_s: list[float] | None = None,
) -> str:
    """Dialogue + ducked bed + SFX -> out_path. Falls back to the dialogue itself without ffmpeg or assets.

    `sfx_at_s` places each cue after the line that spotted it. Without it every cue was summed at t=0,
    so a door slam in beat three landed on the first word. The labels are explicit because an
    unlabelled chain fed sidechaincompress its inputs the other way round, ducking the dialogue with
    the bed and then dropping the bed, so no scene ever shipped with atmosphere under it.
    """
    offsets = list(sfx_at_s or [])
    paired = [(s, offsets[i] if i < len(offsets) else 0.0) for i, s in enumerate(sfx or [])]
    paired = [(s, at) for s, at in paired if Path(s).exists()]
    sfx = [s for s, _ in paired]
    bed = music_bed if (music_bed and Path(music_bed).exists()) else None
    if not available() or (not bed and not sfx):
        return dialogue_path

    inputs = ["-i", dialogue_path]
    if bed:
        inputs += ["-i", bed]
    for s in sfx:
        inputs += ["-i", s]

    parts, mixed = [], ["[dry]"]
    if bed:
        parts.append("[0:a]asplit=2[dry][duck]")
        parts.append(f"[1:a]aloop=loop=-1:size=2e9,lowpass=f=900,volume={BED_GAIN}[raw]")
        parts.append("[raw][duck]sidechaincompress=threshold=0.03:ratio=8:release=300[bed]")
        mixed.append("[bed]")
    else:
        parts.append("[0:a]anull[dry]")
    for i, (_, at) in enumerate(paired):
        idx = (2 if bed else 1) + i
        delay = f"adelay={int(at * 1000)}:all=1," if at > 0 else ""
        parts.append(f"[{idx}:a]{delay}volume={SFX_GAIN}[sfx{i}]")
        mixed.append(f"[sfx{i}]")
    graph = (";".join(parts) + ";" if parts else "") + "".join(mixed) + f"amix=inputs={len(mixed)}:duration=first:normalize=0[out]"

    code, err = await _run(*inputs, "-filter_complex", graph, "-map", "[out]", "-ac", "1", "-ar", "16000", out_path)
    if code != 0:
        logger.warning("ffmpeg mix failed (%s): %s", code, err.decode(errors="ignore")[:200])
        return dialogue_path
    return out_path
