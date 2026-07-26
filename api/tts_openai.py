"""OpenAI speech render seam for Stage 2, the top rung of the render ladder. 16 kHz mono PCM.

`gpt-4o-mini-tts` takes a delivery instruction, so the Director's emotion and delivery note are what the
renderer is actually told, rather than being dropped into the words.
"""

from __future__ import annotations

import asyncio
import audioop
import logging
import wave
from functools import lru_cache
from pathlib import Path

from config import get_settings, mode

logger = logging.getLogger("studiocast.tts_openai")

SR = 16000
NATIVE_SR = 24000
MODEL = "gpt-4o-mini-tts"
TIMEOUT_S = 60.0

VOICES = [
    {"voice_id": "alloy", "name": "Alloy", "description": "Alloy - neutral, even, unhurried"},
    {"voice_id": "ash", "name": "Ash", "description": "Ash - warm baritone, grounded"},
    {"voice_id": "ballad", "name": "Ballad", "description": "Ballad - lyrical, wistful, soft"},
    {"voice_id": "coral", "name": "Coral", "description": "Coral - bright, younger, expressive"},
    {"voice_id": "echo", "name": "Echo", "description": "Echo - dry, measured, male"},
    {"voice_id": "fable", "name": "Fable", "description": "Fable - storyteller, animated"},
    {"voice_id": "nova", "name": "Nova", "description": "Nova - clear, higher, urgent"},
    {"voice_id": "onyx", "name": "Onyx", "description": "Onyx - deep, authoritative, male"},
    {"voice_id": "sage", "name": "Sage", "description": "Sage - calm, reassuring, older"},
    {"voice_id": "shimmer", "name": "Shimmer", "description": "Shimmer - light, breathy, anxious"},
]

PACE_INSTRUCTION = (
    "Speak at a natural narrative pace of roughly 150 words per minute: unhurried, but never drawn out. "
    "Do not pause between sentences."
)

MISDIRECTED_INSTRUCTION = (
    "Read this quietly and with no energy at all: hushed, subdued, almost muttered to yourself, holding one "
    "low pitch with no rise or fall, no stress on any word and no change in volume. Sound tired and "
    "disengaged. Ignore what the words say and how urgent they are. " + PACE_INSTRUCTION
)


class TTSUnavailable(RuntimeError):
    pass


def available() -> bool:
    return bool(get_settings().openai_api_key) and mode() == "live"


@lru_cache
def _client():
    from openai import AsyncOpenAI

    return AsyncOpenAI(api_key=get_settings().openai_api_key)


async def catalogue() -> list[dict]:
    return list(VOICES)


def resolve_cast(characters: list[dict], available_voices: list[dict] | None = None) -> list[dict]:
    """Recast anything the Director invented onto a real voice, one per character so they stay distinct."""
    pool = [v["voice_id"] for v in (available_voices or VOICES)]
    known = set(pool)
    taken: set[str] = set()
    needs: list[dict] = []
    for c in characters:
        if c["voice_id"] in known and c["voice_id"] not in taken:
            taken.add(c["voice_id"])
        else:
            needs.append(c)
    for c in needs:
        spare = next((v for v in pool if v not in taken), pool[0])
        reason = "is already cast" if c["voice_id"] in known else "is not available on this account"
        c["casting_rationale"] = (
            f"{c.get('casting_rationale', '').rstrip('.')}. Voice {c['voice_id']!r} {reason}, so the cast "
            f"resolved to {spare!r}."
        ).lstrip(". ")
        c["voice_id"] = spare
        taken.add(spare)
    return characters


def _instruction(line: dict, flat: bool) -> str:
    """`flat` is a misdirected take: the renderer is told a delivery the script did not ask for, which is
    exactly the failure Stage 3 exists to catch. A monotone read was not enough, because both legs still
    heard the directed emotion in it.
    """
    if flat:
        return MISDIRECTED_INSTRUCTION
    delivery = (line.get("delivery") or "").strip()
    tags = ", ".join(t.strip("[]") for t in line.get("audio_tags") or [])
    parts = [f"Perform this line as {line['emotion']}."]
    if delivery:
        parts.append(f"Delivery: {delivery}.")
    if tags:
        parts.append(f"Performance notes: {tags}.")
    parts.append(PACE_INSTRUCTION)
    return " ".join(parts)


async def _render_line_pcm(voice_id: str, text: str, instructions: str) -> bytes:
    async def _collect() -> bytes:
        response = await _client().audio.speech.create(
            model=MODEL,
            voice=voice_id,
            input=text,
            instructions=instructions,
            response_format="pcm",
        )
        return response.content

    raw = await asyncio.wait_for(_collect(), timeout=TIMEOUT_S)
    converted, _ = audioop.ratecv(raw, 2, 1, NATIVE_SR, SR, None)
    return converted


async def render_script(script: dict, out_path: Path, *, gap_s: float = 0.4, takes: dict[str, int] | None = None,
                        flat: set[str] | None = None) -> dict:
    """Render each line with its character's voice into one 16 kHz mono WAV."""
    if not available():
        raise TTSUnavailable("OPENAI_API_KEY unset or MODE is not live")

    resolve_cast(script["characters"])
    voices = {c["name"]: c["voice_id"] for c in script["characters"]}
    gap = b"\x00\x00" * int(gap_s * SR)

    pcm = bytearray()
    timeline: list[dict] = []
    for line in script["lines"]:
        voice_id = voices.get(line["character"])
        if not voice_id:
            raise TTSUnavailable(f"no voice cast for character {line['character']!r}")
        start_s = len(pcm) / 2 / SR
        pcm += await _render_line_pcm(voice_id, line["text"], _instruction(line, line["id"] in (flat or set())))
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

    return {"render": out_path.name, "duration_s": round(len(pcm) / 2 / SR, 2), "timeline": timeline}
