"""Dual-path emotion seam — Stage 3 QC.

Two independent emotion readings of the rendered line:
- `acoustic_emotion` — a LOCAL SER model (emotion2vec / wav2vec2-IEMOCAP), gated on the
  backend being importable (no key, runs on the Mac).
- `audiollm_emotion` — OpenAI's audio model, `openai_audio_model` (default `gpt-audio`).
  This is the ONLY LLM in Stage-3 QC; GPT-5.6 is the director/critic and is NEVER the
  audio critic (guardrail).

`reconcile()` is pure and encodes the locked rule (DECISIONS #10): flag a line ONLY when
BOTH paths disagree with the directed emotion — one agreeing path clears it. The offline
fallback for either path is `emo.py` over the line text (a text proxy, honestly labelled).

`gpt-4o-audio-preview` was the planned id and returns 404 on this account; `gpt-audio-1.5`
answers this one-word task with intermittent 500s. Confirm the id against `/v1/models` before
changing it — an unreachable audio model silently costs the leg its audio basis.

EVENT-DAY (confirm on the machine): the SER loader + its label set mapping.
"""

from __future__ import annotations

import base64
import logging
from functools import lru_cache
from typing import get_args

from schemas import Emotion

logger = logging.getLogger("studiocast.ser")

EMOTIONS = get_args(Emotion)

_SER_LABEL_MAP = {
    "angry": "angry", "anger": "angry",
    "happy": "happy", "happiness": "happy", "joy": "happy",
    "sad": "sad", "sadness": "sad",
    "fear": "fear", "fearful": "fear",
    "surprise": "surprise", "surprised": "surprise",
    "disgust": "disgust", "disgusted": "disgust",
    "neutral": "neutral", "other": "neutral", "unknown": "neutral", "calm": "neutral",
}


class SERUnavailable(RuntimeError):
    pass


def available() -> bool:
    for mod in ("funasr", "speechbrain"):
        try:
            __import__(mod)
            return True
        except Exception:
            continue
    return False


def _normalize(label: str) -> str:
    return _SER_LABEL_MAP.get(label.strip().lower(), "neutral")


@lru_cache
def _model():
    from funasr import AutoModel

    return AutoModel(model="iic/emotion2vec_plus_large", disable_update=True)


async def acoustic_emotion(audio_path: str) -> str:
    if not available():
        raise SERUnavailable("no local SER backend installed")
    import asyncio

    def _run() -> str:
        res = _model().generate(audio_path, granularity="utterance", extract_embedding=False)
        if not res:
            return "neutral"
        item = res[0]
        labels, scores = item.get("labels", []), item.get("scores", [])
        if not labels:
            return "neutral"
        top = labels[scores.index(max(scores))] if scores else labels[0]
        return _normalize(str(top).split("/")[-1])

    return await asyncio.to_thread(_run)


async def audiollm_emotion(audio_bytes: bytes, fmt: str = "wav", model: str | None = None) -> str:
    import llm

    if not llm.available():
        raise SERUnavailable("audio-LLM unavailable (no OPENAI_API_KEY / DEMO_MODE on)")
    from openai import AsyncOpenAI

    from config import get_settings

    settings = get_settings()
    model = model or settings.openai_audio_model
    client = AsyncOpenAI(api_key=settings.openai_api_key)
    prompt = "Identify the performed emotion. Reply with exactly ONE word from: " + ", ".join(EMOTIONS) + "."
    resp = await client.chat.completions.create(
        model=model,
        modalities=["text"],
        messages=[
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {"type": "input_audio", "input_audio": {"data": base64.b64encode(audio_bytes).decode(), "format": fmt}},
                ],
            }
        ],
        timeout=30,
    )
    word = (resp.choices[0].message.content or "").strip().lower()
    return word if word in EMOTIONS else "neutral"


def reconcile(directed: str, acoustic: str, audiollm: str) -> dict:
    """Locked dual-path rule: flag ONLY when BOTH paths disagree with the direction."""
    acoustic_ok = acoustic == directed
    audiollm_ok = audiollm == directed
    agree = acoustic_ok or audiollm_ok
    detected = directed if agree else acoustic
    return {"detected_emotion": detected, "emotion_agreement": agree, "should_flag": not agree}
