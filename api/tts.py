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


class TTSUnavailable(RuntimeError):
    pass


def available() -> bool:
    settings = get_settings()
    return bool(settings.elevenlabs_api_key) and not settings.demo_mode


@lru_cache
def _client():
    from elevenlabs.client import AsyncElevenLabs

    return AsyncElevenLabs(api_key=get_settings().elevenlabs_api_key)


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
