import asyncio
import logging

import arcs
import audience
import audiomix
import demomix
import foreshadow
import ipa
import llm
import metrics
import music
import orchestrator
import producer
import qc_live
import reportcard
import runcache
import ser
import storage
import tts_openai
import voice
from cache import RENDERS_DIR, key, lookup
from config import get_settings, mode
from db import get_db

logger = logging.getLogger("studiocast.pipeline")
from jobs import Job, StageFailed, store
from schemas import (
    Beat,
    CharacterCast,
    Cliffhanger,
    FixSuggestion,
    Line,
    LineCheck,
    PerformanceScript,
    QCReport,
    QCSummary,
    RewriteResult,
    StoryHealthReport,
)

DEMO_PACE_S = {"analyze": 7.0, "direct": 17.0, "qc": 10.0}


def _pace(stage: str, steps: int) -> float:
    """Seconds to wait between a demo stage's events, so a cached run arrives at the speed the live one does
    rather than dumping whole. Live is paced by its own calls and waits for nothing.
    """
    if steps <= 0 or mode() == "live":
        return 0.0
    return DEMO_PACE_S[stage] * get_settings().demo_pace_scale / steps

ANALYZE_INSTRUCTIONS = (
    "You are the Shadow Reader: read this chapter the way an impatient serialized-audio "
    "listener would. Report the emotional beats, the cliffhanger strength as a RELATIVE "
    "band with grounded rationale (not an absolute prediction), confusion hotspots, and "
    "concrete fix suggestions. Never claim to predict churn or paying behaviour. Never use em "
    "dashes or en dashes in your prose."
)

DIRECT_INSTRUCTIONS = (
    "You are the Director: cast a distinct voice per character with a short rationale, "
    "write one performance line per beat with a directed emotion and delivery note plus "
    "inline audio tags, and spot SFX and music cues. Name each character exactly as the source "
    "names them, in the shortest form a listener would recognise, and never as a description of "
    "their role: 'Watson', never 'Holmes's companion' or 'the trainer's employer'. An unnamed "
    "speaker is 'Narrator'. Never use em dashes or en dashes in the dialogue or the rationales. "
    "Return only the structured script."
)


def _direct_instructions(voices: list[dict]) -> str:
    """Casting is only real if the ids exist: an unconstrained Director invents voice_ids the renderer
    rejects, silently dropping every live render to the local fallback.
    """
    if not voices:
        return DIRECT_INSTRUCTIONS
    listing = "; ".join(f"{v['voice_id']} = {v['description']}" for v in voices)
    return (
        f"{DIRECT_INSTRUCTIONS} Cast voice_id values ONLY from this catalogue, a different one "
        f"per character, choosing on the described character of each voice: {listing}"
    )

REWRITE_INSTRUCTIONS = (
    "You are the story editor: rewrite the single weakest beat to strengthen its turn and "
    "cliffhanger, grounded in suspense structure (withhold the method, widen the Zeigarnik gap). "
    "Stay faithful to the source's voice. Return the target beat, the rewritten beat, and a "
    "one-line rationale. Never claim a retention or churn number. Never use em dashes or en "
    "dashes in your prose."
)


def _generic_analysis(text: str) -> dict:
    sentences = [s.strip() for s in text.replace("!", ".").replace("?", ".").split(".") if s.strip()]
    picks = sentences[:5] or ["Opening beat."]
    beats = [
        Beat(index=i, summary=s[:80], valence=round(-0.4 + 0.8 * (i / max(len(picks) - 1, 1)), 2), tension=0.5)
        for i, s in enumerate(picks)
    ]
    arc_name, _ = arcs.classify([b.valence for b in beats])
    return StoryHealthReport(
        beats=beats,
        cliffhanger=Cliffhanger(
            band="Moderate",
            strength_0_100=50,
            rationale="There is tension here, but the hook could pull harder into the next scene.",
            citations=["Brewer & Lichtenstein 1982"],
        ),
        confusion_hotspots=[],
        fix_suggestions=[FixSuggestion(target="ending", suggestion="End on an unresolved question to widen the Zeigarnik gap.")],
        arc_name=arc_name,
        hook_score_0_100=50,
    ).model_dump()


def _generic_script(text: str) -> dict:
    stripped = text.strip()
    first = (stripped.split(". ")[0] if stripped else "...")[:120]
    return PerformanceScript(
        characters=[CharacterCast(name="Narrator", voice_id="demo_narrator", casting_rationale="Neutral narration for an unscripted passage.")],
        lines=[Line(id="l1", character="Narrator", text=first, emotion="neutral", delivery="measured", audio_tags=[])],
        sfx_cues=[],
        music_cues=[],
    ).model_dump()


def _generic_qc(text: str = "") -> dict:
    """The no-render report. It measures nothing, so it asserts nothing and holds rather than clearing an
    unmeasured render.
    """
    return QCReport(
        line_checks=[],
        flags=[],
        summary=QCSummary(
            verdict="hold",
            reasons=["Nothing was rendered, so nothing was measured. No listen-back check ran."],
            flagged_line_ids=[],
        ),
        lufs=None,
        render=None,
        duration_s=None,
        timeline=[],
        ab_demo=None,
        voice_distinctiveness=[],
        pronunciation=ipa.guides(text) if text else [],
    ).model_dump()

_LUFS_CACHE: dict[tuple[str, int], float | None] = {}


async def _cached_lufs(render: str | None) -> float | None:
    """Loudness of a cached scene, measured off the file every time rather than read from the fixture. None
    when there is no ffmpeg to ask.
    """
    if not render:
        return None
    path = RENDERS_DIR / render
    if not path.exists():
        return None
    slot = (render, path.stat().st_mtime_ns)
    if slot not in _LUFS_CACHE:
        _LUFS_CACHE[slot] = await audiomix.measure_lufs(str(path))
    return _LUFS_CACHE[slot]


def _recompute_pace(report: dict) -> None:
    """Words per minute from the timeline the render actually has, and the pacing flag that follows.

    The fixtures asserted 129 to 150 wpm on lines whose own start_s and end_s give up to 254, because
    gen_renders raises the `say` rate to fit each line into a fixed slot. The rate is real, so it is
    measured here and the pacing flag is derived from it rather than hand-authored.
    """
    timing = {t["line_id"]: t for t in report.get("timeline") or []}
    paced = []
    for check in report.get("line_checks") or []:
        t = timing.get(check["line_id"])
        if not t:
            continue
        dur = max(0.01, t["end_s"] - t["start_s"])
        check["wpm"] = round(len(t["text"].split()) / dur * 60, 1)
        if not (qc_live.WPM_LOW <= check["wpm"] <= qc_live.WPM_HIGH):
            paced.append((check["line_id"], check["wpm"]))

    flagged = {f["line_id"] for f in report.get("flags") or []}
    for line_id, wpm in paced:
        if line_id in flagged:
            continue
        report["flags"].append({
            "line_id": line_id,
            "type": "pacing",
            "detail": f"{wpm} wpm sits outside the {qc_live.WPM_LOW} to {qc_live.WPM_HIGH} band.",
            "severity": "low",
        })
    if report.get("flags"):
        report["summary"]["flagged_line_ids"] = sorted({f["line_id"] for f in report["flags"]})
        report["summary"]["verdict"] = "hold"


async def _live_structured(schema, instructions: str, text: str) -> dict:
    try:
        parsed = await llm.complete_structured(instructions=instructions, input_text=text, schema=schema)
    except Exception as exc:
        raise StageFailed(f"The model did not answer ({type(exc).__name__}). Switch to demo mode to run the cached scenes.") from exc
    return parsed.model_dump()


async def rewrite_run(text: str) -> dict:
    if mode() == "live":
        parsed = await _live_structured(RewriteResult, REWRITE_INSTRUCTIONS, text)
        return {**parsed, "source": "live"}
    entry = lookup(text)
    if entry and entry.get("rewrite"):
        return {**entry["rewrite"], "source": "demo"}
    stripped = text.strip()
    tail = (stripped.split(". ")[-1] if stripped else "the scene")[:120]
    return RewriteResult(
        target="weakest beat: the ending",
        rewrite=f"Hold on the unresolved threat: {tail}, but leave the how unsaid, so the question follows them into the next episode.",
        rationale="Widens the Zeigarnik gap by withholding the method: the mechanism retention is known to depend on.",
        source="demo",
    ).model_dump()


def _augment_analysis(report: dict, text: str) -> dict:
    """Attach the derived Stage-1 signals we own deterministically, never the LLM's job. Cache keeps its hand-
    authored values.
    """
    valences = [b["valence"] for b in report.get("beats", [])]
    report["consistency"] = arcs.consistency(valences) if len(valences) >= 1 else None
    if report["consistency"]:
        report["arc_name"] = report["consistency"]["arc"]
    report["foreshadowing"] = foreshadow.track(text)
    return report


async def _replay(job: Job, stage: str, text: str, extra: str = "") -> dict | None:
    """Serve a stored live result instead of paying for the same call twice. Labelled as a replay, never as
    a fresh measurement.
    """
    hit = runcache.get(stage, text, extra)
    if not hit:
        return None
    result, age = hit
    if stage == "qc":
        render = result.get("render")
        if render and not (RENDERS_DIR / render).exists():
            return None
    await store.emit(job, "progress", {
        "message": f"Reusing this chapter's live run from {runcache.age_label(age)}. Nothing was re-measured.",
        "source": "live",
        "replay": True,
    })
    return result


async def analyze_run(job: Job, text: str, fresh: bool = False) -> None:
    job.status = "running"
    live = mode() == "live"
    if live and not fresh and (cached := await _replay(job, "analyze", text)):
        await store.finish(job, cached)
        return
    reactions = ["Wait, who's talking here?", "Okay. I need the next episode."]
    beat = _pace("analyze", 1 + len(reactions))
    await store.emit(job, "progress", {"message": "Reading it like your most impatient subscriber...", "source": mode()})
    await asyncio.sleep(beat)
    for reaction in reactions:
        await store.emit(job, "reaction", {"text": reaction})
        await asyncio.sleep(beat)
    if live:
        report = _augment_analysis(await _live_structured(StoryHealthReport, ANALYZE_INSTRUCTIONS, text), text)
    elif entry := lookup(text):
        report = StoryHealthReport(**entry["analysis"]).model_dump()
    else:
        report = _augment_analysis(_generic_analysis(text), text)
    if live:
        run_plan = await orchestrator.plan(text)
        if run_plan:
            report["plan"] = run_plan.model_dump()
            await store.emit(job, "plan", report["plan"])
        if audience.enabled() and orchestrator.runs(run_plan, "audience_panel"):
            result = await audience.panel(text)
            report["audience"] = result.model_dump() if result else None
    if report.get("audience"):
        await store.emit(job, "audience", report["audience"])
    if live:
        runcache.put("analyze", text, report)
    await store.finish(job, report)


async def _voice_lock(script: dict, project_id: str, voices: list[dict] | None = None) -> None:
    """Locks stay per project so a character keeps one voice across episodes. Resolution runs after locks are
    applied, so the id persisted is one this account can actually render.
    """
    try:
        db = get_db()
        locked = await db.get_voice_casts(project_id)
        for c in script["characters"]:
            if c["name"] in locked:
                c["voice_id"] = locked[c["name"]]
        if voices:
            try:
                script["characters"] = tts_openai.resolve_cast(script["characters"], voices)
            except tts_openai.TTSUnavailable:
                logger.exception("cast could not be resolved to renderable voices")
        for c in script["characters"]:
            await db.upsert_voice_cast(project_id, c["name"], c["voice_id"], c.get("casting_rationale", ""))
    except Exception:
        logger.exception("voice-lock persistence failed for project %s", project_id)


async def direct_run(job: Job, text: str, project_id: str = "demo", fresh: bool = False) -> None:
    job.status = "running"
    live = mode() == "live"
    if live and not fresh and (cached := await _replay(job, "direct", text)):
        await store.finish(job, cached)
        return
    await store.emit(job, "progress", {"message": "Casting voices and directing every line...", "source": mode()})
    voices: list[dict] = []
    if live:
        voices = await tts_openai.catalogue()
        script = await _live_structured(PerformanceScript, _direct_instructions(voices), text)
    elif entry := lookup(text):
        script = PerformanceScript(**entry["script"]).model_dump()
    else:
        script = _generic_script(text)
    await _voice_lock(script, project_id, voices)
    beat = _pace("direct", 1 + len(script["lines"]))
    await asyncio.sleep(beat)
    for line in script["lines"]:
        await store.emit(job, "line", line)
        await asyncio.sleep(beat)
    if live:
        runcache.put("direct", text, script)
    await store.finish(job, script)


def _cover_mood(script: dict | None) -> str:
    """The cover palette, taken from the bed the Director's own mood cue matched.

    It was hardcoded "tension" for every cached scene and "neutral" for everything else, which left
    four of the five palettes in cover.py unreachable.
    """
    cues = (script or {}).get("music_cues") or []
    for match in music.match(cues):
        bed = match.get("matched_bed")
        if bed:
            return bed.removesuffix("_bed.wav")
    return "neutral"


TITLE_MAX = 60


def suggest_title(text: str, entry: dict | None = None) -> str:
    """A ready-made chapter keeps the name it is known by; a paste is named by its opening sentence."""
    if entry and entry.get("title"):
        return entry["title"]
    first = (text.strip().split(". ")[0] if text.strip() else "").strip()
    if len(first) > TITLE_MAX:
        first = first[:TITLE_MAX].rsplit(" ", 1)[0]
    return first.rstrip(" ,;:-") or "Untitled scene"


def _title(text: str, entry: dict | None, chosen: str | None = None) -> str:
    """A name the publisher typed wins; otherwise fall back to the suggestion."""
    return (chosen or "").strip()[:200] or suggest_title(text, entry)


async def publish(text: str, project_id: str = "demo", owner_id: str | None = None,
                  qc_job_id: str | None = None, script_job_id: str | None = None,
                  title: str | None = None) -> dict:
    short_id = key(text)[:16]
    live_script = _live_script(text, script_job_id)
    live_qc = _live_report(text, qc_job_id, live_script)
    known = lookup(text)
    if live_qc:
        scene = {
            "short_id": short_id,
            "title": _title(text, known, title),
            "render": live_qc.get("render"),
            "cover": f"/shares/{short_id}/cover.svg",
            "verdict": (live_qc.get("summary") or {}).get("verdict", "hold"),
            "duration_s": live_qc.get("duration_s"),
            "characters": [c["name"] for c in (live_script or {}).get("characters") or []] or ["Narrator"],
            "mood": _cover_mood(live_script),
        }
    elif entry := known:
        scene = {
            "short_id": short_id,
            "title": _title(text, entry, title),
            "render": entry.get("render_fixed") or entry.get("render"),
            "cover": f"/shares/{short_id}/cover.svg",
            "verdict": "publish",
            "duration_s": entry.get("duration_s"),
            "characters": [c["name"] for c in entry["script"]["characters"]],
            "mood": _cover_mood(entry.get("script")),
        }
    else:
        scene = {
            "short_id": short_id,
            "title": _title(text, known, title),
            "render": None,
            "cover": f"/shares/{short_id}/cover.svg",
            "verdict": "hold",
            "duration_s": None,
            "characters": ["Narrator"],
            "mood": _cover_mood(None),
        }
    if mode() == "live" and storage.available():
        try:
            await _offload_blobs(scene, short_id)
        except Exception:
            logger.exception("blob offload failed for %s; publishing with local render", short_id)
    await get_db().create_share(short_id, scene, owner_id=owner_id)
    return {"short_id": short_id}


async def _offload_blobs(scene: dict, short_id: str) -> None:
    import cover as cover_gen

    if scene.get("render"):
        url = await storage.upload_file(RENDERS_DIR / scene["render"], f"renders/{short_id}.wav")
        if url:
            scene["render_url"] = url
    cover_url = await storage.upload_bytes(
        cover_gen.svg(scene["title"], scene["mood"]).encode(), f"covers/{short_id}.svg", "image/svg+xml"
    )
    if cover_url:
        scene["cover_url"] = cover_url


class UnknownLine(Exception):
    pass


def _job_result(job_id: str | None, marker: str) -> dict | None:
    prior = store.get(job_id) if job_id else None
    return prior.result if prior and prior.result and marker in prior.result else None


def _live_script(text: str, script_job_id: str | None) -> dict | None:
    """The directed script for this chapter: the job while it is in memory, the stored live run after that.

    Jobs are evicted five minutes after they finish, and a report stays on screen far longer than that. A
    line the reviewer is still looking at has to stay regeneratable, so neither seam may depend on the job.
    """
    if script := _job_result(script_job_id, "lines"):
        return script
    if mode() != "live":
        return None
    hit = runcache.get("direct", text)
    return hit[0] if hit else None


def _live_report(text: str, qc_job_id: str | None, script: dict | None) -> dict | None:
    """The QC report for this chapter, recovered the same way. The stored report is keyed by the script it
    measured, and by nothing when that run had no script job to fingerprint.
    """
    if prior := _job_result(qc_job_id, "line_checks"):
        return prior
    if mode() != "live":
        return None
    for extra in dict.fromkeys([runcache.fingerprint(script), ""]):
        hit = runcache.get("qc", text, extra)
        if hit:
            return hit[0]
    return None


async def regenerate(text: str, line_id: str, qc_job_id: str | None = None, script_job_id: str | None = None) -> dict:
    import copy

    if mode() == "live":
        return await _live_regenerate(text, line_id, qc_job_id, script_job_id)

    entry = lookup(text)
    qc = copy.deepcopy(entry["qc"]) if (entry and entry.get("qc")) else _generic_qc()

    if line_id not in {c["line_id"] for c in qc["line_checks"]}:
        raise UnknownLine(line_id)

    if entry and entry.get("render_fixed"):
        qc["render"] = entry["render_fixed"]
    qc["dialogue"] = qc.get("render")
    measured = await _remeasure_line(qc, line_id)
    if entry:
        qc["render"] = await demomix.ensure(qc.get("render"), entry.get("script"), qc.get("timeline"))

    qc["flags"] = [f for f in qc["flags"] if f["line_id"] != line_id] if measured else qc["flags"]
    remaining = {f["line_id"] for f in qc["flags"]}
    qc["summary"]["flagged_line_ids"] = sorted(remaining)
    qc["summary"]["verdict"] = "hold" if remaining else "publish"
    qc["summary"]["reasons"] = (
        [f"Line {line_id} was re-rendered and re-measured; both paths now agree with the direction."]
        if not remaining
        else qc["summary"]["reasons"]
    )
    qc["regenerated_line_ids"] = sorted({*qc.get("regenerated_line_ids", []), line_id})
    return qc


async def _remeasure_line(qc: dict, line_id: str) -> bool:
    """Re-read the swapped render for one line. Returns whether both paths now agree.

    This used to overwrite ser_emotion, audiollm_emotion and detected_emotion to the directed value
    and set agreement True, asserting three readings nobody took.
    """
    check = next((c for c in qc["line_checks"] if c["line_id"] == line_id), None)
    timing = next((t for t in qc.get("timeline") or [] if t["line_id"] == line_id), None)
    render = qc.get("dialogue") or qc.get("render")
    if not check or not timing or not render:
        return False
    path = RENDERS_DIR / render
    if not path.exists():
        return False

    directed = check["directed_emotion"]
    segment = await asyncio.to_thread(qc_live._slice_wav, str(path), timing["start_s"], timing["end_s"])
    (acoustic, ser_basis, arousal), (audiollm, audiollm_basis) = await asyncio.gather(
        qc_live._acoustic_leg(directed, timing["text"], segment, None),
        qc_live._audiollm_leg(timing["text"], segment),
    )
    verdict = ser.reconcile(directed, acoustic, audiollm)
    check.update(
        ser_emotion=acoustic,
        ser_basis=ser_basis,
        arousal=arousal,
        audiollm_emotion=audiollm,
        audiollm_basis=audiollm_basis,
        detected_emotion=verdict["detected_emotion"],
        emotion_agreement=verdict["emotion_agreement"],
    )
    return not verdict["should_flag"]


async def _live_regenerate(text: str, line_id: str, qc_job_id: str | None, script_job_id: str | None) -> dict:
    """Re-render the scene with the flagged line on a fresh take, then measure that take. The verdict flips
    only when the new audio actually reads as directed.
    """
    script = _live_script(text, script_job_id)
    prior = _live_report(text, qc_job_id, script)
    if not prior or not script:
        raise StageFailed("The QC report for this scene could not be recovered. Run Audio QC again before regenerating a line.")
    if line_id not in {c["line_id"] for c in prior["line_checks"]}:
        raise UnknownLine(line_id)

    takes = {lid: 1 for lid in {*prior.get("regenerated_line_ids", []), line_id}}
    render_meta = await qc_live.render_scene(script, text or "live", takes=takes)
    if not render_meta:
        raise StageFailed("The re-render produced no audio, so nothing could be measured.")
    qc = await qc_live.live_qc(script, render_meta)
    qc["regenerated_line_ids"] = sorted(takes)
    return qc


async def feedback(text: str, line_id: str, action: str, qc_job_id: str | None = None) -> dict:
    """Record a reviewer accepting or rejecting a flag, from the report rather than the client."""
    live = _live_report(text, qc_job_id, _live_script(text, None))
    entry = None if live else lookup(text)
    if not live and (not entry or not entry.get("qc")):
        raise UnknownLine(line_id)
    report = QCReport(**(live or entry["qc"])).model_dump()
    if line_id not in {c["line_id"] for c in report["line_checks"]}:
        raise UnknownLine(line_id)
    await metrics.record_feedback(report, line_id, report.get("render") or "unknown", action)
    return {"recorded": action, "line_id": line_id}


async def _live_qc_run(text: str, script_job_id: str | None) -> dict:
    """Render and measure for real. Every failure here is reported, because a QC report nobody measured is
    the one thing this stage must never hand back.
    """
    script = None
    if script_job_id:
        prior = store.get(script_job_id)
        if prior and prior.result and "lines" in prior.result:
            script = prior.result
    if script is None:
        raise StageFailed("Run The Director first: there is no performance script to render.")
    if not qc_live.can_render():
        raise StageFailed("No renderer is configured, so there is no audio to listen back to. Set OPENAI_API_KEY or switch to demo mode.")
    try:
        script["characters"] = tts_openai.resolve_cast(script["characters"], await tts_openai.catalogue())
        render_meta = await qc_live.render_scene(script, text or "live")
    except Exception as exc:
        raise StageFailed(f"The render did not complete ({type(exc).__name__}). Switch to demo mode to run the cached scenes.") from exc
    if not render_meta:
        raise StageFailed("The render produced no audio, so nothing could be measured.")
    return await qc_live.live_qc(script, render_meta)


def _analysis_for(text: str, entry: dict | None, analysis_job_id: str | None) -> dict | None:
    if analysis_job_id:
        prior = store.get(analysis_job_id)
        if prior and prior.result and "beats" in prior.result:
            return prior.result
    if entry:
        return entry.get("analysis")
    return None


async def qc_run(job: Job, text: str = "", script_job_id: str | None = None,
                 analysis_job_id: str | None = None, fresh: bool = False) -> None:
    job.status = "running"
    live = mode() == "live"
    print_key = runcache.fingerprint(_job_result(script_job_id, "lines")) if live else ""
    if live and not fresh and (cached := await _replay(job, "qc", text, print_key)):
        await store.finish(job, cached)
        return
    entry = lookup(text) if text and not live else None
    await store.emit(job, "progress", {"message": "Listening back to the render before publish...", "source": mode()})
    if live:
        report = await _live_qc_run(text, script_job_id)
    elif entry:
        report = QCReport(**entry["qc"]).model_dump()
        report["dialogue"] = report.get("render")
        report["render"] = await demomix.ensure(
            report.get("render"), entry.get("script"), report.get("timeline")
        )
        report["lufs"] = await _cached_lufs(report.get("render"))
        _recompute_pace(report)
        report["voice_distinctiveness"] = await asyncio.to_thread(
            voice.distinctiveness,
            str(RENDERS_DIR / report["dialogue"]) if report.get("dialogue") else None,
            report.get("timeline") or [],
        )
    else:
        report = _generic_qc(text)
    beat = _pace("qc", 2 + len(report["line_checks"]))
    await asyncio.sleep(beat)
    for check in report["line_checks"]:
        await store.emit(job, "check", check)
        await asyncio.sleep(beat)

    if get_settings().qc_report_card:
        report["report_card"] = reportcard.build(report)
        for row in report["report_card"]:
            await store.emit(job, "report_row", row)
            await asyncio.sleep(beat)

    analysis = _analysis_for(text, entry, analysis_job_id)
    verdict = await producer.decide(report, analysis)
    report["producer"] = verdict.model_dump()
    await store.emit(job, "producer", report["producer"])
    await asyncio.sleep(beat)
    await metrics.record_qc(report, report.get("render") or job.id)
    if live:
        runcache.put("qc", text, report, print_key)
    await store.finish(job, report)
