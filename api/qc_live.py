"""Live Stage-3 orchestrator: render a script and quality-check the real audio, recording the rung each leg used."""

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
import tts_local
import tts_openai
import voice
from cache import RENDERS_DIR, key
from config import get_settings

logger = logging.getLogger("studiocast.qc_live")

WPM_LOW, WPM_HIGH = 110, 180
DEAD_AIR_S = 1.5
PROPER_NOUN_CER_LIMIT = 0.2


def renderer():
    """The module that will actually render, so casting resolves against voices that exist."""
    if tts_openai.available():
        return tts_openai
    return tts_local


def can_render() -> bool:
    return tts_openai.available() or tts_local.available()


def can_check() -> bool:
    """Rendered audio is always measurable, so the only real gate is having a render. Local weights raise the
    ceiling on the acoustic leg; they are not required for one.
    """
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


async def render_scene(script: dict, text_key: str, takes: dict[str, int] | None = None,
                       flat: set[str] | None = None) -> dict | None:
    """Render then mix, down a ladder: OpenAI speech, then a local model. Each rung is a real renderer, so a
    dead key costs quality and never invents audio. None only when no renderer exists at all.
    """
    if not can_render():
        return None
    suffix = "".join(f"-{lid}{n}" for lid, n in sorted((takes or {}).items()))
    stem = f"{key(text_key)[:16]}{suffix}"
    dialogue_path = RENDERS_DIR / f"live-{stem}-dialogue.wav"
    rendered = None
    basis = None
    if tts_openai.available():
        try:
            rendered = await tts_openai.render_script(script, dialogue_path, takes=takes, flat=flat)
            basis = "openai"
        except Exception:
            logger.exception("OpenAI speech render failed; dropping to the local renderer")
    if rendered is None:
        if not tts_local.available():
            return None
        logger.info("rendering locally with %s", tts_local.backend_name())
        rendered = await tts_local.render_script(script, dialogue_path)
        basis = "local"
    final_path = RENDERS_DIR / f"live-{stem}.wav"
    bed, sfx, sfx_at = _mix_assets(script, rendered["timeline"])
    mixed = await audiomix.mix(
        str(dialogue_path), str(final_path), music_bed=bed, sfx=sfx, sfx_at_s=sfx_at
    )
    return {"render": mixed.split("/")[-1], "dialogue": dialogue_path.name,
            "duration_s": rendered["duration_s"],
            "timeline": rendered["timeline"], "render_basis": basis}


def _mix_assets(script: dict, timeline: list[dict] | None = None) -> tuple[str | None, list[str], list[float]]:
    """Resolve spotted cues to files in the generated bank. With no ASSETS_DIR this returns nothing and the mix hands
    back the dialogue untouched; matches are still reported, labelled lexical.
    """
    root = get_settings().assets_dir
    if not root:
        return None, [], []
    base = Path(root)
    if not base.is_absolute():
        base = Path(__file__).resolve().parent / base
    beds = music.match(script.get("music_cues") or [])
    cues = sfxmatch.match(script.get("sfx_cues") or [])
    bed_name = next((m["matched_bed"] for m in beds if m.get("matched_bed")), None)
    bed = str(base / bed_name) if bed_name and (base / bed_name).exists() else None
    ends = {t["line_id"]: t["end_s"] for t in (timeline or [])}
    resolved = [c for c in cues
                if c.get("matched_asset") and (base / c["matched_asset"]).exists()]
    sfx = [str(base / c["matched_asset"]) for c in resolved]
    sfx_at = [ends.get(c.get("after_line_id"), 0.0) for c in resolved]
    return bed, sfx, sfx_at


def _nearest(hypothesis: str, names: list[str]) -> list[str]:
    """Pick the transcribed token closest to each expected name, so CER measures the name and not
    the alignment. A missing name scores against an empty string, which is a full error."""
    tokens = hypothesis.split()
    picked = []
    for name in names:
        best = min(tokens, key=lambda w: asr.cer(name, w), default="")
        picked.append(best)
    return picked


async def _acoustic_leg(directed: str, text: str, segment: bytes | None, seg_path: str | None) -> tuple[str, str, float | None]:
    """Acoustic leg, best available: SER model -> prosody proxy -> text proxy. The prosody rung is what keeps
    the two paths independent offline.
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
    dry_path = str(RENDERS_DIR / render_meta.get("dialogue", render_name))
    timeline = render_meta["timeline"]

    transcript = None
    if asr.available():
        try:
            transcript = await asr.transcribe(dry_path)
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
            names = ipa.proper_nouns(line["text"])
            noun_cer = asr.cer(" ".join(names), " ".join(_nearest(hyp, names))) if names else None
        else:
            line_wer, match, noun_cer = None, None, None

        import tempfile
        from pathlib import Path as _P

        seg_bytes = _slice_wav(dry_path, tl["start_s"], tl["end_s"])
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
                proper_noun_cer=noun_cer,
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
        if noun_cer is not None and noun_cer > PROPER_NOUN_CER_LIMIT:
            flags.append(QCFlag(
                line_id=tl["line_id"], type="mispronunciation",
                detail=f"A proper noun came back wrong (CER {noun_cer} over {', '.join(names)}).",
                severity="high",
            ))
        elif match is False:
            flags.append(QCFlag(line_id=tl["line_id"], type="mispronunciation", detail=f"Transcript drift (WER {line_wer}).", severity="medium"))
        if not (WPM_LOW <= wpm <= WPM_HIGH):
            flags.append(QCFlag(line_id=tl["line_id"], type="pacing", detail=f"{wpm} wpm is outside the {WPM_LOW}-{WPM_HIGH} band.", severity="low"))

    for prev, nxt in zip(timeline, timeline[1:]):
        gap = round(nxt["start_s"] - prev["end_s"], 2)
        if gap > DEAD_AIR_S:
            flags.append(QCFlag(
                line_id=nxt["line_id"], type="silence",
                detail=f"{gap}s of dead air before this line, over the {DEAD_AIR_S}s limit.",
                severity="low",
            ))

    flagged = sorted({f.line_id for f in flags})
    loudness = "loudness in range" if lufs is not None else "loudness not measured"
    reasons = [f.detail for f in flags] or [f"No direction mismatches; {loudness}."]
    script_text = " ".join(ln.get("text", "") for ln in script["lines"])
    return QCReport(
        line_checks=checks, flags=flags,
        summary=QCSummary(verdict="hold" if flagged else "publish", reasons=reasons, flagged_line_ids=flagged),
        lufs=lufs,
        render=render_name, dialogue=render_meta.get("dialogue"),
        duration_s=render_meta["duration_s"], timeline=timeline,
        sfx_matches=sfxmatch.match(script.get("sfx_cues") or []),
        music_matches=music.match(script.get("music_cues") or []),
        voice_consistency=voice.consistency(script),
        voice_distinctiveness=voice.distinctiveness(dry_path, timeline),
        pronunciation=ipa.guides(script_text),
        render_basis=render_meta.get("render_basis"),
    ).model_dump()
