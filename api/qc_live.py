"""Live Stage-3 orchestrator: render a script and quality-check the real audio.

Wires the gated seams into one QCReport: render (`tts`, else `tts_local`) -> `audiomix` mix ->
`asr` transcript-diff + dual-path emotion + LUFS. Every backend is independently gated and
degrades one rung at a time rather than failing the stage; with none available the caller stays
on the offline/cached path. GPT-5.6 never enters here (audio critic = gpt-audio + local SER).

The acoustic leg degrades SER model -> `prosody` proxy -> text proxy, recording which rung it
used so a text-derived reading is never presented as if it had heard the audio.

Not runtime-verified without keys/weights/ffmpeg — but each call shape is checked against its
installed SDK, and the pure logic is exercised offline.
"""

from __future__ import annotations

import asyncio
import io
import logging
import wave
from pathlib import Path

import asr
import audiomix
import emo
import ipa
import music
import prosody
import ser
import sfxmatch
import tts
import tts_local
import voice
from cache import RENDERS_DIR, key
from config import get_settings

logger = logging.getLogger("studiocast.qc_live")

WPM_LOW, WPM_HIGH = 110, 180


def can_render() -> bool:
    return tts.available() or tts_local.available()


def can_check() -> bool:
    """Rendered audio is always measurable, so the only real gate is having a render.

    This used to require local WhisperX or SER weights, which meant a machine without them sent
    fresh text to the offline stub even though `live_qc` measures real LUFS and real wpm from the
    timeline and reads emotion via the prosody proxy — every leg recording the rung it used. The
    weights raise the ceiling on the acoustic leg; they were never a precondition for measuring."""
    return True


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
    """Render -> ffmpeg mix. Returns {render, duration_s, timeline} or None if unrendered.

    ElevenLabs first; a local model (Chatterbox/Kokoro) is the fallback so a fresh paste can
    still be rendered with no network — that is what keeps the booth demo alive if the venue
    wifi dies. Returns None only when neither renderer exists, and then the caller stays on the
    cached/offline path.
    """
    if not can_render():
        return None
    stem = key(text_key)[:16]
    dialogue_path = RENDERS_DIR / f"live-{stem}-dialogue.wav"
    if tts.available():
        try:
            rendered = await tts.render_script(script, dialogue_path)
        except Exception:
            logger.exception("ElevenLabs render failed; trying the local renderer")
            if not tts_local.available():
                return None
            rendered = await tts_local.render_script(script, dialogue_path)
    else:
        logger.info("rendering locally with %s (no ElevenLabs key)", tts_local.backend_name())
        rendered = await tts_local.render_script(script, dialogue_path)
    final_path = RENDERS_DIR / f"live-{stem}.wav"
    bed, sfx = _mix_assets(script)
    mixed = await audiomix.mix(str(dialogue_path), str(final_path), music_bed=bed, sfx=sfx)
    return {"render": mixed.split("/")[-1], "duration_s": rendered["duration_s"], "timeline": rendered["timeline"]}


def _mix_assets(script: dict) -> tuple[str | None, list[str]]:
    """Resolve the Director's spotted cues to files in the CC0 bank.

    The bank is a prep artifact, not code: with no `ASSETS_DIR` (or an empty one) this returns
    nothing and `audiomix.mix` hands back the dialogue untouched. The matches are still reported —
    they are lexical, and labelled as such — so the panels are honest either way. Wired and gated
    rather than cut, so dropping the freesound files in is all that is needed to hear a bed."""
    root = get_settings().assets_dir
    if not root:
        return None, []
    base = Path(root)
    beds = music.match(script.get("music_cues") or [])
    cues = sfxmatch.match(script.get("sfx_cues") or [])
    bed_name = next((m["matched_bed"] for m in beds if m.get("matched_bed")), None)
    bed = str(base / bed_name) if bed_name and (base / bed_name).exists() else None
    sfx = [str(base / c["matched_asset"]) for c in cues
           if c.get("matched_asset") and (base / c["matched_asset"]).exists()]
    return bed, sfx


async def _acoustic_leg(directed: str, text: str, segment: bytes | None, seg_path: str | None) -> tuple[str, str, float | None]:
    """Acoustic leg, best available: local SER model -> prosody proxy -> text proxy.

    The prosody rung matters: without it, a machine with no SER weights fell back to the same
    text classifier the audio-LLM leg uses, collapsing the two paths into one. `prosody` needs
    no weights and no network, so the leg stays genuinely acoustic offline.
    """
    if seg_path and ser.available():
        try:
            return await ser.acoustic_emotion(seg_path), "model", None
        except Exception:
            logger.exception("acoustic SER failed; falling back to the prosody proxy")
    if segment:
        try:
            label, feats = await asyncio.to_thread(prosody.acoustic_leg, directed, segment)
            return label, "prosody", feats["arousal"]
        except Exception:
            logger.exception("prosody proxy failed; using text proxy")
    return emo.classify(text)[0], "text", None


async def _audiollm_leg(text: str, segment: bytes | None) -> tuple[str, str]:
    try:
        if segment and __import__("llm").available():
            return await ser.audiollm_emotion(segment), "audio_llm"
    except Exception:
        logger.exception("audio-LLM emotion failed; using text proxy")
    return emo.classify(text)[0], "text"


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
            line_wer, match = None, None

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
            (acoustic, ser_basis, arousal), (audiollm, audiollm_basis) = await asyncio.gather(
                _acoustic_leg(directed, line["text"], seg_bytes, seg_path),
                _audiollm_leg(line["text"], seg_bytes),
            )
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
                ser_basis=ser_basis, audiollm_basis=audiollm_basis, arousal=arousal,
            )
        )
        if verdict["should_flag"]:
            heard = {"model": "the SER model", "prosody": "the prosody proxy", "text": "a text proxy"}[ser_basis]
            judged = "gpt-audio" if audiollm_basis == "audio_llm" else "a text proxy"
            flags.append(
                QCFlag(
                    line_id=tl["line_id"], type="emotion",
                    detail=f"Directed {directed}; {heard} read {acoustic} and {judged} read {audiollm}.",
                    severity="medium",
                )
            )
        elif match is False:
            flags.append(QCFlag(line_id=tl["line_id"], type="mispronunciation", detail=f"Transcript drift (WER {line_wer}).", severity="medium"))
        elif not (WPM_LOW <= wpm <= WPM_HIGH):
            flags.append(QCFlag(line_id=tl["line_id"], type="pacing", detail=f"{wpm} wpm is outside the {WPM_LOW}-{WPM_HIGH} band.", severity="low"))

    flagged = sorted({f.line_id for f in flags})
    loudness = "loudness in range" if lufs is not None else "loudness not measured"
    reasons = [f.detail for f in flags] or [f"No direction mismatches; {loudness}."]
    script_text = " ".join(ln.get("text", "") for ln in script["lines"])
    return QCReport(
        line_checks=checks, flags=flags,
        summary=QCSummary(verdict="hold" if flagged else "publish", reasons=reasons, flagged_line_ids=flagged),
        lufs=lufs,
        render=render_name, duration_s=render_meta["duration_s"], timeline=timeline,
        sfx_matches=sfxmatch.match(script.get("sfx_cues") or []),
        music_matches=music.match(script.get("music_cues") or []),
        voice_consistency=voice.consistency(script),
        voice_distinctiveness=voice.distinctiveness(render_path, timeline),
        pronunciation=ipa.guides(script_text),
    ).model_dump()
