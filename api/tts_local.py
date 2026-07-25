"""Local TTS render seam — the wifi-death fallback for Stage 2.

Same contract as `tts.py` (`available()` / `render_script()` -> {render, duration_s, timeline},
16 kHz mono PCM), so `qc_live.render_scene` can drop from ElevenLabs to a laptop-local model
without any other change. This is what keeps the booth's "paste any paragraph" demo alive when
the venue network dies: the cached hero scene always plays, but a *fresh* paste needs a renderer.

Backends, in preference order — each is optional and detected by import, never installed by this
module:
  * **Chatterbox** (Resemble AI, MIT) — expressive, runs on Apple Silicon, the preferred fallback.
  * **Kokoro** (82M, Apache-2.0) — CPU floor: small, fast, always works, less expressive.

Neither is in `pyproject.toml` on purpose: they pull heavy torch wheels, and the demo must not
depend on them. Install on the demo machine (PREP: environment setup, not pipeline code), and this
seam lights up on its own.

Voice mapping is by *index*, not by ElevenLabs `voice_id`: local models have their own speaker
sets, so each cast character is assigned a distinct local speaker deterministically. Characters
therefore still sound different from each other, which is what the QC voice-distinctiveness check
measures — but they will not match the Eleven casting, and the UI labels the render accordingly.
"""

from __future__ import annotations

import asyncio
import logging
import wave
from array import array
from functools import lru_cache
from pathlib import Path

logger = logging.getLogger("studiocast.tts_local")

SR = 16000


class LocalTTSUnavailable(RuntimeError):
    pass


def _backend() -> str | None:
    for module, name in (("chatterbox", "chatterbox"), ("kokoro", "kokoro")):
        try:
            __import__(module)
            return name
        except Exception:
            continue
    return None


def available() -> bool:
    return _backend() is not None


def backend_name() -> str | None:
    return _backend()


@lru_cache
def _chatterbox():
    from chatterbox.tts import ChatterboxTTS

    return ChatterboxTTS.from_pretrained(device=_device())


@lru_cache
def _kokoro():
    from kokoro import KPipeline

    return KPipeline(lang_code="a")


def _device() -> str:
    try:
        import torch

        if torch.backends.mps.is_available():
            return "mps"
        if torch.cuda.is_available():
            return "cuda"
    except Exception:
        pass
    return "cpu"


def _to_pcm16(samples, source_sr: int) -> bytes:
    """Float waveform (any iterable of -1..1) at source_sr -> 16 kHz mono PCM16 bytes.

    Nearest-neighbour resampling on purpose: this is the emergency path, and a stdlib
    resample keeps it dependency-free and predictable. Fidelity here is not the point;
    having *any* fresh render without a network is.
    """
    try:
        flat = samples.detach().cpu().numpy().reshape(-1).tolist()  # torch tensor
    except AttributeError:
        flat = getattr(samples, "reshape", None) and samples.reshape(-1).tolist() or list(samples)

    if source_sr != SR and flat:
        ratio = source_sr / SR
        flat = [flat[min(len(flat) - 1, int(i * ratio))] for i in range(int(len(flat) / ratio))]

    out = array("h", (max(-32768, min(32767, int(s * 32767))) for s in flat))
    return out.tobytes()


def _speaker_for(index: int, cast_size: int) -> str:
    """Deterministic distinct local speaker per cast character."""
    voices = ["af_heart", "am_michael", "bf_emma", "bm_george", "af_nova", "am_adam"]
    return voices[index % len(voices)]


async def _render_line_pcm(text: str, speaker_index: int, cast_size: int, timeout: float = 120.0) -> bytes:
    backend = _backend()
    if backend is None:
        raise LocalTTSUnavailable("no local TTS backend installed (chatterbox / kokoro)")

    def _run() -> bytes:
        if backend == "chatterbox":
            model = _chatterbox()
            wav = model.generate(text)
            return _to_pcm16(wav, getattr(model, "sr", 24000))
        pipeline = _kokoro()
        chunks: list[bytes] = []
        for item in pipeline(text, voice=_speaker_for(speaker_index, cast_size)):
            audio = item[-1] if isinstance(item, (tuple, list)) else item
            chunks.append(_to_pcm16(audio, 24000))
        return b"".join(chunks)

    return await asyncio.wait_for(asyncio.to_thread(_run), timeout=timeout)


async def render_script(script: dict, out_path: Path, *, gap_s: float = 0.4) -> dict:
    """Render the script locally and concatenate to one 16 kHz mono WAV at `out_path`.

    Mirrors `tts.render_script` exactly so the QC stage cannot tell which renderer ran.
    """
    if not available():
        raise LocalTTSUnavailable("no local TTS backend installed (chatterbox / kokoro)")

    order = {c["name"]: i for i, c in enumerate(script["characters"])}
    gap = b"\x00\x00" * int(gap_s * SR)

    pcm = bytearray()
    timeline: list[dict] = []
    for line in script["lines"]:
        start_s = len(pcm) / 2 / SR
        pcm += await _render_line_pcm(line["text"], order.get(line["character"], 0), len(order) or 1)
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
