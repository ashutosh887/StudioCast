"""ElevenLabs v3 render seam — Stage 2 (PerformanceScript -> audio).

Gated exactly like `llm.py`: the live path fires only when `ELEVENLABS_API_KEY`
is set AND `DEMO_MODE` is off. With no key the caller falls back to the cached /
deterministically-generated render (`scripts/gen_renders.py`), so the offline demo
is unchanged. Output is 16 kHz mono PCM, written straight to a stdlib WAV that drops
into the existing `/renders` mount (206 range serving already verified) and
wavesurfer without an mp3 decode step.

EVENT-DAY (confirm before relying on it, same discipline as the OpenAI model id):
verify the exact ElevenLabs Python SDK method + params in the dashboard/docs — the
preferred path is ONE Text-to-Dialogue request for the whole <=2,000-char scene
(DECISIONS #12); the per-line loop below is the documented single-voice fallback
(PREP Spike-1 fallback). Music bed + SFX + ducking (ffmpeg `sidechaincompress`) are
the adjacent mix step, not this module.
"""

from __future__ import annotations

import asyncio
import logging
import wave
from functools import lru_cache
from pathlib import Path

from config import get_settings

logger = logging.getLogger("studiocast.tts")

SR = 16000
RENDERABLE_CATEGORIES = ("premade", "cloned", "generated", "professional")
_CATALOGUE: list[dict] = []


class TTSUnavailable(RuntimeError):
    pass


def available() -> bool:
    settings = get_settings()
    return bool(settings.elevenlabs_api_key) and not settings.demo_mode


@lru_cache
def _client():
    from elevenlabs.client import AsyncElevenLabs

    return AsyncElevenLabs(api_key=get_settings().elevenlabs_api_key)


async def catalogue(timeout: float = 20.0) -> list[dict]:
    """The voices this account may actually render with, newest fetch cached for the process.

    Casting used to be whatever `voice_id` the Director invented, which ElevenLabs rejects —
    and a free plan additionally refuses shared *library* voices (402 paid_plan_required), so
    a well-known id like Rachel's fails too. Only ids returned here are safe to render."""
    if not available():
        return []
    if _CATALOGUE:
        return _CATALOGUE
    try:
        page = await asyncio.wait_for(_client().voices.get_all(), timeout=timeout)
    except Exception:
        logger.exception("voice catalogue fetch failed; casting cannot be constrained")
        return []
    for v in page.voices:
        if v.category in RENDERABLE_CATEGORIES:
            _CATALOGUE.append({"voice_id": v.voice_id, "name": (v.name or "").split(" - ")[0],
                               "description": (v.name or "")})
    return _CATALOGUE


def resolve_cast(characters: list[dict], available_voices: list[dict]) -> list[dict]:
    """Force every character onto a renderable voice, keeping voices distinct per character
    (voice distinctiveness is a Stage-3 check, so two characters must never share an id) and
    deterministic in cast order so replaying a script casts identically.

    A remap is disclosed in the rationale: the Director's reasoning described the voice it
    asked for, and presenting it against a substituted voice would misattribute it."""
    if not available_voices:
        return characters
    catalogue_by_id = {v["voice_id"]: v for v in available_voices}
    taken = {c.get("voice_id") for c in characters if c.get("voice_id") in catalogue_by_id}
    spare = [v for v in available_voices if v["voice_id"] not in taken]
    for c in characters:
        if c.get("voice_id") in catalogue_by_id:
            continue
        if not spare:
            raise TTSUnavailable(f"only {len(available_voices)} renderable voices for {len(characters)} characters")
        pick = spare.pop(0)
        c["voice_id"] = pick["voice_id"]
        c["casting_rationale"] = (
            f"{(c.get('casting_rationale') or '').rstrip('. ')}. Recast to {pick['name']} "
            "because the directed voice is not available on this ElevenLabs account."
        ).lstrip(". ")
    return characters


async def _render_line_pcm(voice_id: str, text: str, model_id: str = "eleven_v3", timeout: float = 60.0) -> bytes:
    if not available():
        raise TTSUnavailable("ELEVENLABS_API_KEY unset or DEMO_MODE on")

    async def _collect() -> bytes:
        chunks: list[bytes] = []
        stream = _client().text_to_speech.convert(
            voice_id=voice_id,
            text=text,
            model_id=model_id,
            output_format="pcm_16000",
        )
        async for chunk in stream:
            if chunk:
                chunks.append(chunk)
        return b"".join(chunks)

    return await asyncio.wait_for(_collect(), timeout=timeout)


async def render_script(script: dict, out_path: Path, *, gap_s: float = 0.4) -> dict:
    """Render each line with its character's voice and concatenate to one 16 kHz mono
    WAV at `out_path`. Returns {render, duration_s, timeline} for the QCReport/Scene.
    Raises TTSUnavailable when not keyed so the caller can fall back offline."""
    if not available():
        raise TTSUnavailable("ELEVENLABS_API_KEY unset or DEMO_MODE on")

    voices = {c["name"]: c["voice_id"] for c in script["characters"]}
    gap = b"\x00\x00" * int(gap_s * SR)

    pcm = bytearray()
    timeline: list[dict] = []
    for line in script["lines"]:
        voice_id = voices.get(line["character"])
        if not voice_id:
            raise TTSUnavailable(f"no voice cast for character {line['character']!r}")
        start_s = len(pcm) / 2 / SR
        pcm += await _render_line_pcm(voice_id, line["text"])
        end_s = len(pcm) / 2 / SR
        timeline.append(
            {
                "line_id": line["id"],
                "character": line["character"],
                "text": line["text"],
                "start_s": round(start_s, 2),
                "end_s": round(end_s, 2),
            }
        )
        pcm += gap

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out_path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(bytes(pcm))

    return {
        "render": out_path.name,
        "duration_s": round(len(pcm) / 2 / SR, 2),
        "timeline": timeline,
    }
