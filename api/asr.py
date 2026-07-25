"""WhisperX transcript-diff seam — Stage 3 (render -> word timestamps + WER/CER).

Gated on the local backend being importable (WhisperX / faster-whisper run offline on
the Mac — no key). `wer()` and `cer()` are pure and usable now; `transcribe()` activates
once the weights are installed on the demo machine.

EVENT-DAY (confirm on the machine): the exact WhisperX load/align call + model size.
The offline QC path has no audio to transcribe, so it assumes transcript_match with wer=0.
"""

from __future__ import annotations

import asyncio
import logging
from functools import lru_cache

logger = logging.getLogger("studiocast.asr")

TRANSCRIBE_TIMEOUT_S = 120.0


class ASRUnavailable(RuntimeError):
    pass


def available() -> bool:
    for mod in ("whisperx", "faster_whisper"):
        try:
            __import__(mod)
            return True
        except Exception:
            continue
    return False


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
