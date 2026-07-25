"""Transcript-diff seam for Stage 3: render to word timestamps plus WER/CER."""

from __future__ import annotations

import asyncio
import logging
from functools import lru_cache

logger = logging.getLogger("studiocast.asr")

TRANSCRIBE_TIMEOUT_S = 120.0


class ASRUnavailable(RuntimeError):
    pass


def available() -> bool:
    """Probes exactly what `_model` imports. Naming a second backend the transcribe path cannot use made this
    claim the top rung off a package it never calls.
    """
    try:
        __import__("whisperx")
    except Exception:
        return False
    return True


def _edit_distance(ref: list[str], hyp: list[str]) -> int:
    row = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, 1):
        prev, row[0] = row[0], i
        for j, h in enumerate(hyp, 1):
            cur = row[j]
            row[j] = min(row[j] + 1, row[j - 1] + 1, prev + (r != h))
            prev = cur
    return row[len(hyp)]


def wer(reference: str, hypothesis: str) -> float:
    ref, hyp = reference.lower().split(), hypothesis.lower().split()
    if not ref:
        return 0.0 if not hyp else 1.0
    return round(_edit_distance(ref, hyp) / len(ref), 3)


def cer(reference: str, hypothesis: str) -> float:
    ref, hyp = list(reference.lower()), list(hypothesis.lower())
    if not ref:
        return 0.0 if not hyp else 1.0
    return round(_edit_distance(ref, hyp) / len(ref), 3)


@lru_cache
def _model():
    import whisperx

    return whisperx.load_model("small", "cpu", compute_type="int8")


async def transcribe(audio_path: str) -> dict:
    """Local WhisperX transcription -> {"text", "words": [{word, start, end}]}."""
    if not available():
        raise ASRUnavailable("WhisperX / faster-whisper not installed")

    def _run() -> dict:
        import whisperx

        audio = whisperx.load_audio(audio_path)
        result = _model().transcribe(audio, batch_size=16)
        align_model, meta = whisperx.load_align_model(language_code=result.get("language", "en"), device="cpu")
        aligned = whisperx.align(result["segments"], align_model, meta, audio, "cpu")
        words = [
            {"word": w.get("word", ""), "start": w.get("start"), "end": w.get("end")}
            for seg in aligned.get("segments", [])
            for w in seg.get("words", [])
        ]
        text = " ".join(w["word"] for w in words).strip() or " ".join(s.get("text", "") for s in result["segments"]).strip()
        return {"text": text, "words": words}

    return await asyncio.wait_for(asyncio.to_thread(_run), timeout=TRANSCRIBE_TIMEOUT_S)
