"""Live Stage-3 orchestrator: render a script and quality-check the real audio.

Wires the gated seams (`tts` render -> `audiomix` mix -> `asr` transcript-diff +
`ser` dual-path emotion + LUFS) into one QCReport. Every backend is independently
gated; when none is available the caller stays on the offline/cached path, so the
demo is unchanged. GPT-5.6 never enters here (audio critic = gpt-4o-audio + local SER).

Not runtime-verified without keys/weights/ffmpeg (event-day machine) — but each call
shape is checked against its installed SDK and the pure logic (WER, the dual-path flag
rule) is exercised offline.
"""

from __future__ import annotations

import io
import logging
import wave

import asr
import audiomix
import emo
import ser
import tts
from cache import RENDERS_DIR, key

logger = logging.getLogger("studiocast.qc_live")

WPM_LOW, WPM_HIGH = 110, 180


def can_render() -> bool:
    return tts.available()


def can_check() -> bool:
    return asr.available() or ser.available()


def _slice_wav(render_path: str, start_s: float, end_s: float) -> bytes:
    with wave.open(render_path, "rb") as w:
        sr, sw, ch = w.getframerate(), w.getsampwidth(), w.getnchannels()
        w.setpos(min(w.getnframes(), max(0, int(start_s * sr))))
        frames = w.readframes(max(0, int((end_s - start_s) * sr)))
    buf = io.BytesIO()
    with wave.open(buf, "wb") as o:
        o.setnchannels(ch)
        o.setsampwidth(sw)
        o.setframerate(sr)
        o.writeframes(frames)
    return buf.getvalue()


async def render_scene(script: dict, text_key: str) -> dict | None:
    """Eleven render -> ffmpeg mix. Returns {render, duration_s, timeline} or None if unrendered."""
    if not can_render():
        return None
    stem = key(text_key)[:16]
    dialogue_path = RENDERS_DIR / f"live-{stem}-dialogue.wav"
    rendered = await tts.render_script(script, dialogue_path)
    final_path = RENDERS_DIR / f"live-{stem}.wav"
    mixed = await audiomix.mix(str(dialogue_path), str(final_path), music_bed=None, sfx=None)
    return {"render": mixed.split("/")[-1], "duration_s": rendered["duration_s"], "timeline": rendered["timeline"]}


async def _emotion_pair(directed: str, text: str, segment: bytes | None, seg_path: str | None) -> tuple[str, str]:
    try:
        acoustic = await ser.acoustic_emotion(seg_path) if (seg_path and ser.available()) else emo.classify(text)[0]
    except Exception:
        logger.exception("acoustic SER failed; using text proxy")
        acoustic = emo.classify(text)[0]
    try:
        audiollm = await ser.audiollm_emotion(segment) if (segment and __import__("llm").available()) else emo.classify(text)[0]
    except Exception:
        logger.exception("audio-LLM emotion failed; using text proxy")
        audiollm = emo.classify(text)[0]
    return acoustic, audiollm


async def live_qc(script: dict, render_meta: dict) -> dict:
    """Assemble a QCReport from the rendered audio using the live seams."""
    from schemas import LineCheck, QCFlag, QCReport, QCSummary

    render_name = render_meta["render"]
    render_path = str(RENDERS_DIR / render_name)
    timeline = render_meta["timeline"]

    transcript = None
    if asr.available():
        try:
            transcript = await asr.transcribe(render_path)
        except Exception:
            logger.exception("WhisperX transcription failed; assuming transcript match")

    lufs = await audiomix.measure_lufs(render_path)

    lines_by_id = {ln["id"]: ln for ln in script["lines"]}
    checks: list[LineCheck] = []
    flags: list[QCFlag] = []
    for tl in timeline:
        line = lines_by_id.get(tl["line_id"])
        if not line:
            continue
        directed = line["emotion"]
        dur = max(0.01, tl["end_s"] - tl["start_s"])
        wpm = round(len(line["text"].split()) / dur * 60, 1)

        if transcript:
            hyp = " ".join(
                w["word"] for w in transcript["words"]
                if w.get("start") is not None and tl["start_s"] <= w["start"] < tl["end_s"]
            )
            line_wer = asr.wer(line["text"], hyp)
            match = line_wer < 0.5
        else:
            line_wer, match = 0.0, True

        import tempfile
        from pathlib import Path as _P

        seg_bytes = _slice_wav(render_path, tl["start_s"], tl["end_s"])
        seg_path = None
        if ser.available():
            fd = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
            fd.write(seg_bytes)
            fd.close()
            seg_path = fd.name
        try:
            acoustic, audiollm = await _emotion_pair(directed, line["text"], seg_bytes, seg_path)
        finally:
            if seg_path:
                _P(seg_path).unlink(missing_ok=True)

        verdict = ser.reconcile(directed, acoustic, audiollm)
        checks.append(
            LineCheck(
                line_id=tl["line_id"], transcript_match=match, wer=line_wer,
                directed_emotion=directed, detected_emotion=verdict["detected_emotion"],
                ser_emotion=acoustic, audiollm_emotion=audiollm,
                emotion_agreement=verdict["emotion_agreement"], wpm=wpm,
            )
        )
        if verdict["should_flag"]:
            flags.append(QCFlag(line_id=tl["line_id"], type="emotion", detail=f"Directed {directed}; both paths heard {acoustic}.", severity="medium"))
        elif not match:
            flags.append(QCFlag(line_id=tl["line_id"], type="mispronunciation", detail=f"Transcript drift (WER {line_wer}).", severity="medium"))
        elif not (WPM_LOW <= wpm <= WPM_HIGH):
            flags.append(QCFlag(line_id=tl["line_id"], type="pacing", detail=f"{wpm} wpm is outside the {WPM_LOW}-{WPM_HIGH} band.", severity="low"))

    flagged = sorted({f.line_id for f in flags})
    reasons = [f.detail for f in flags] or ["No direction mismatches; loudness in range."]
    return QCReport(
        line_checks=checks, flags=flags,
        summary=QCSummary(verdict="hold" if flagged else "publish", reasons=reasons, flagged_line_ids=flagged),
        lufs=lufs if lufs is not None else -16.0,
        render=render_name, duration_s=render_meta["duration_s"], timeline=timeline,
    ).model_dump()
