"""ElevenLabs v3 render seam for Stage 2. Output is 16 kHz mono PCM, written straight to a stdlib WAV."""

from __future__ import annotations

import asyncio
import hashlib
import logging
import wave
from functools import lru_cache
from pathlib import Path

from config import get_settings, mode

logger = logging.getLogger("studiocast.tts")

SR = 16000
RENDERABLE_CATEGORIES = ("premade", "cloned", "generated", "professional")
_CATALOGUE: list[dict] = []


class TTSUnavailable(RuntimeError):
    pass


def available() -> bool:
    return bool(get_settings().elevenlabs_api_key) and mode() == "live"


@lru_cache
def _client():
    from elevenlabs.client import AsyncElevenLabs

    return AsyncElevenLabs(api_key=get_settings().elevenlabs_api_key)


async def catalogue(timeout: float = 20.0) -> list[dict]:
    """The voices this account may actually render with, cached for the process. Only ids returned here are
    safe to render.
    """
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
    """Force every character onto a renderable voice, distinct per character and deterministic in cast order. A
    remap is disclosed in the rationale rather than passed off as the directed voice.
    """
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


def _seed(voice_id: str, text: str, take: int = 0) -> int:
    """A stable seed per line and take, so the same direction re-renders to the same take.

    The A/B moment claims the only difference between the two clips is the direction. That only holds
    if a re-render is reproducible, so the seed is derived from the line rather than left to chance.
    A regenerate asks for a different take, which is what the take number moves.
    """
    return int(hashlib.sha256(f"{voice_id}:{text}:{take}".encode()).hexdigest()[:8], 16)


def directed_text(line: dict) -> str:
    """What v3 is actually asked to say. The Director's audio tags are inline markup, so a render that drops
    them is undirected audio being called a directed take.
    """
    tags = "".join(f"[{t.strip('[]')}]" for t in line.get("audio_tags") or [])
    return f"{tags} {line['text']}".strip() if tags else line["text"]


FLAT_SETTINGS = {"stability": 1.0, "similarity_boost": 0.75, "style": 0.0, "use_speaker_boost": False}


async def _render_line_pcm(voice_id: str, text: str, model_id: str = "eleven_v3", timeout: float = 60.0,
                           take: int = 0, flat: bool = False) -> bytes:
    """`flat` pins the voice to maximum stability and no style, which is how a deliberately undirected take is
    produced. It is a renderer setting, not a detector: the audio really is delivered without expression.
    """
    if not available():
        raise TTSUnavailable("ELEVENLABS_API_KEY unset or MODE is not live")

    async def _collect() -> bytes:
        chunks: list[bytes] = []
        stream = _client().text_to_speech.convert(
            voice_id=voice_id,
            text=text,
            model_id=model_id,
            output_format="pcm_16000",
            seed=_seed(voice_id, text, take),
            **({"voice_settings": FLAT_SETTINGS} if flat else {}),
        )
        async for chunk in stream:
            if chunk:
                chunks.append(chunk)
        return b"".join(chunks)

    return await asyncio.wait_for(_collect(), timeout=timeout)


async def render_script(script: dict, out_path: Path, *, gap_s: float = 0.4, takes: dict[str, int] | None = None,
                        flat: set[str] | None = None) -> dict:
    """Render each line with its character's voice into one 16 kHz mono WAV. `takes` bumps named lines onto a
    different take, which is how a regenerate gets new audio rather than the same bytes.
    """
    if not available():
        raise TTSUnavailable("ELEVENLABS_API_KEY unset or MODE is not live")

    voices = {c["name"]: c["voice_id"] for c in script["characters"]}
    gap = b"\x00\x00" * int(gap_s * SR)

    pcm = bytearray()
    timeline: list[dict] = []
    for line in script["lines"]:
        voice_id = voices.get(line["character"])
        if not voice_id:
            raise TTSUnavailable(f"no voice cast for character {line['character']!r}")
        start_s = len(pcm) / 2 / SR
        pcm += await _render_line_pcm(
            voice_id,
            directed_text(line),
            take=(takes or {}).get(line["id"], 0),
            flat=line["id"] in (flat or set()),
        )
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
