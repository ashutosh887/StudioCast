import asyncio
import inspect
import os
import json
import time

import pytest

from conftest import HERO, OVERRULE, go_live, run_stage

from schemas import (
    Beat,
    QCFlag,
    CharacterCast,
    Cliffhanger,
    FixSuggestion,
    Line,
    PerformanceScript,
    QCReport,
    RewriteResult,
    StoryHealthReport,
)

NOVEL = "The lighthouse keeper had not slept in three days when the radio crackled."


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_manifest_matches_schema():
    import cache

    entry = next(iter(cache.load_manifest()["entries"].values()))
    StoryHealthReport(**entry["analysis"])
    PerformanceScript(**entry["script"])
    QCReport(**entry["qc"])
    RewriteResult(**entry["rewrite"])


def test_analyze_hero(client):
    _, result = run_stage(client, "analyze", {"text": HERO})
    r = StoryHealthReport(**result)
    assert r.arc_name == "Icarus"
    assert len(r.beats) == 3
    assert r.cliffhanger.band in ("Weak", "Moderate", "Strong")


def test_analyze_hero_stretch_signals(client):
    _, result = run_stage(client, "analyze", {"text": HERO})
    r = StoryHealthReport(**result)
    assert r.consistency and r.consistency.arc == "Icarus" and r.consistency.samples > 0
    assert 0.0 <= r.consistency.stability <= 1.0
    assert len(r.foreshadowing) >= 1
    assert any(p.status == "open" for p in r.foreshadowing)


def test_foreshadow_and_consistency_offline():
    import arcs
    import foreshadow

    c = arcs.consistency([-0.6, 1.0, -0.8])
    assert c["arc"] == "Icarus" and 0.0 <= c["stability"] <= 1.0 and c["samples"] > 0
    pairs = foreshadow.track(
        "A raven settled on the windowsill. Long, uneventful days went by in the house. At dusk the raven returned once more."
    )
    assert any(p["status"] == "paid_off" for p in pairs)
    opens = foreshadow.track(
        "The weather turned grey outside. A strange revolver appeared briefly. Nothing eventful happened here. The quiet ending arrived at last."
    )
    assert any(p["status"] == "open" for p in opens)


def test_direct_hero_and_voice_lock(client):
    _, result = run_stage(client, "direct", {"text": HERO})
    script = PerformanceScript(**result)
    assert [c.name for c in script.characters] == ["Helen", "Holmes"]
    voices = client.get("/voices", params={"project_id": "demo"}).json()
    assert voices.get("Helen") and voices.get("Holmes")


def test_qc_hero(client):
    _, result = run_stage(client, "qc", {"text": HERO})
    qc = QCReport(**result)
    assert qc.summary.verdict == "hold"
    assert qc.render and qc.timeline and qc.ab_demo
    assert qc.voice_distinctiveness
    l3 = next(c for c in qc.line_checks if c.line_id == "l3")
    assert not l3.emotion_agreement
    assert l3.ser_emotion and l3.audiollm_emotion
    assert "regenerated_line_ids" in result and result["regenerated_line_ids"] == []


def test_qc_holds_uncached_text_when_there_is_no_render_to_measure(client):
    """An absence of flags is not a clean check."""
    _, result = run_stage(client, "qc", {"text": NOVEL})
    report = QCReport(**result)

    assert report.summary.verdict == "hold"
    assert report.lufs is None, "no render means no loudness figure"
    assert report.render is None and report.timeline == []
    assert report.line_checks == [], "a line check would assert a measurement that never happened"
    assert result["producer"]["decision"] == "hold"
    assert result["producer"]["basis"] == "policy", "an unmeasured render is not sent to the model"


def test_cached_loudness_is_measured_off_the_render_not_carried_in_the_fixture(client):
    """A fixture may carry a figure only if the file backing it does."""
    import audiomix
    from cache import RENDERS_DIR, load_manifest

    for entry in load_manifest()["entries"].values():
        assert (entry.get("qc") or {}).get("lufs") is None, "fixture must not assert a loudness"

    _, result = run_stage(client, "qc", {"text": HERO})
    report = QCReport(**result)
    if not audiomix.available():
        assert report.lufs is None
        return
    measured = asyncio.run(audiomix.measure_lufs(str(RENDERS_DIR / report.render)))
    assert report.lufs == measured, f"reported {report.lufs}, file measures {measured}"


def test_qc_hero_stage3_stretch(client):
    _, result = run_stage(client, "qc", {"text": HERO})
    qc = QCReport(**result)
    sfx = next(s for s in qc.sfx_matches if s.after_line_id == "l1")
    assert sfx.matched_asset == "train_whistle.wav" and sfx.score > 0
    mm = next(m for m in qc.music_matches if m.at_line_id == "l1")
    assert mm.matched_bed == "tension_bed.wav" and mm.score > 0
    assert {v.character for v in qc.voice_consistency} == {"Helen", "Holmes"}
    assert all(v.single_voice for v in qc.voice_consistency)
    assert any(p.term == "Holmes" and p.ipa for p in qc.pronunciation)


def test_stage3_modules_offline():
    import ipa
    import sfxmatch
    import voice

    import music

    assert sfxmatch.match([{"after_line_id": "l1", "description": "a door slammed"}])[0]["matched_asset"] == "door_slam.wav"
    assert sfxmatch.match([{"after_line_id": None, "description": "quiet nothing here"}])[0]["matched_asset"] is None
    assert music.match([{"at_line_id": "l1", "mood": "tense and ominous"}])[0]["matched_bed"] == "tension_bed.wav"
    vc = voice.consistency(
        {"characters": [{"name": "A", "voice_id": "v1"}, {"name": "B", "voice_id": ""}], "lines": [{"character": "A"}, {"character": "A"}, {"character": "B"}, {"character": "Ghost"}]}
    )
    by = {v["character"]: v for v in vc}
    assert by["A"]["lines"] == 2 and by["A"]["consistent"]
    assert not by["B"]["consistent"]
    assert not by["Ghost"]["consistent"]
    assert ipa.guides("Sherlock met Dracula")[0]["term"] in ("Sherlock", "Dracula")


def test_rewrite_hero_and_generic(client):
    hero = client.post("/rewrite", json={"text": HERO}).json()
    assert "beat 1" in hero["target"]
    generic = client.post("/rewrite", json={"text": NOVEL}).json()
    RewriteResult(**generic)


def test_regenerate_flips_to_publish(client):
    before = client.post("/qc", json={"text": HERO})  # noqa: F841
    r = client.post("/regenerate", json={"text": HERO, "line_id": "l3"})
    assert r.status_code == 200
    qc = QCReport(**r.json())
    assert qc.summary.verdict == "publish"
    assert qc.regenerated_line_ids == ["l3"]
    assert not qc.flags


def test_regenerate_measures_the_swapped_render_instead_of_asserting_it(client):
    """Regenerate used to overwrite ser_emotion, audiollm_emotion and detected_emotion to the
    directed value and set agreement True, asserting three readings nobody took. It now re-reads the
    fixed render, so the flip to publish rests on a measurement and every leg records its rung.
    """
    r = client.post("/regenerate", json={"text": HERO, "line_id": "l3"})
    assert r.status_code == 200
    qc = QCReport(**r.json())
    l3 = next(c for c in qc.line_checks if c.line_id == "l3")

    assert l3.ser_basis is not None, "the acoustic leg must record the rung that read the new render"
    assert l3.audiollm_basis is not None
    assert qc.render and "fixed" in qc.render, "the measurement must describe the swapped file"
    assert l3.emotion_agreement and qc.summary.verdict == "publish"


def test_publish_share_cover_export(client):
    sid = client.post("/publish", json={"text": HERO}).json()["short_id"]
    scene = client.get(f"/shares/{sid}")
    assert scene.status_code == 200
    body = scene.json()
    assert body["title"] and body["render"] and body["verdict"] == "publish"
    cover = client.get(f"/shares/{sid}/cover.svg")
    assert cover.status_code == 200 and cover.headers["content-type"].startswith("image/svg")
    exp = client.get(f"/export/{sid}")
    assert exp.status_code == 200
    assert "StudioCast" in exp.headers.get("content-disposition", "")


def test_ffmpeg_resolves_through_the_wheel_when_there_is_no_system_binary(monkeypatch):
    """A deployed runtime cannot be told to brew install, so resolution must not stop at PATH."""
    import shutil

    import audiomix

    monkeypatch.setattr(shutil, "which", lambda _: None)
    audiomix.binary.cache_clear()
    assert audiomix.available(), "with no PATH binary it must fall through to the wheel"
    assert audiomix.source() == "bundled wheel"

    monkeypatch.setattr(shutil, "which", lambda _: "/usr/bin/ffmpeg")
    audiomix.binary.cache_clear()
    assert audiomix.source() == "system", "a real system binary must win over the wheel"

    monkeypatch.setenv("FFMPEG_BINARY", __file__)
    audiomix.binary.cache_clear()
    assert audiomix.binary() == __file__, "an explicit override must win over both"
    assert audiomix.source() == "pinned"

    monkeypatch.delenv("FFMPEG_BINARY")
    import config

    monkeypatch.setattr(config.get_settings(), "ffmpeg_binary", __file__)
    audiomix.binary.cache_clear()
    assert audiomix.binary() == __file__, "the .env key must work, not just the env var"

    monkeypatch.setattr(config.get_settings(), "ffmpeg_binary", "/nope/ffmpeg")
    monkeypatch.setattr(shutil, "which", lambda _: None)
    monkeypatch.setitem(__import__("sys").modules, "imageio_ffmpeg", None)
    audiomix.binary.cache_clear()
    assert audiomix.binary() is None, "no rung available must degrade, never raise"
    assert not audiomix.available()
    audiomix.binary.cache_clear()


def test_view_count_single_increment(client):
    sid = client.post("/publish", json={"text": HERO}).json()["short_id"]
    v1 = client.get(f"/shares/{sid}").json()["view_count"]
    v2 = client.get(f"/shares/{sid}").json()["view_count"]
    assert v2 == v1 + 1, "each scene GET should count exactly one view"


def test_metrics_summary_and_export(client, monkeypatch):
    import main

    monkeypatch.setattr(main.settings, "admin_key", "test-admin-key")
    key = {"x-admin-key": "test-admin-key"}
    run_stage(client, "qc", {"text": HERO})
    s = client.get("/metrics/summary", headers=key).json()
    assert s["total_events"] >= 3
    assert client.post("/metrics/export").status_code == 401, "a write needs the key"
    exp = client.post("/metrics/export", headers={"x-admin-key": "test-admin-key"}).json()
    assert exp["rows"] >= 3 and exp["path"].endswith(".parquet")
    assert exp["path"].startswith(os.environ["EXPORT_DIR"])


def test_qc_flywheel_is_idempotent_per_render(client):
    run_stage(client, "qc", {"text": HERO})
    once = client.get("/metrics/summary").json()["total_events"]
    run_stage(client, "qc", {"text": HERO})
    run_stage(client, "qc", {"text": HERO})
    twice = client.get("/metrics/summary").json()["total_events"]
    assert twice == once


def test_evals_report(client):
    body = client.get("/evals/report").json()
    assert body["emotion"]["n"] == 30
    for name in ("emotion", "arc"):
        b = body[name]
        assert 0.0 <= b["accuracy"] <= 1.0
        assert -1.0 <= b["cohen_kappa"] <= 1.0
        assert len(b["confusion"]) == len(b["classes"])
        assert b["caveat"]
    assert "valence_spearman" in body["emotion"]


def test_eval_metrics_pure():
    import eval as evals

    assert evals.cohen_kappa(["a", "b", "a"], ["a", "b", "a"], ["a", "b"]) == 1.0
    assert round(evals.spearman([1, 2, 3], [1, 2, 3]), 3) == 1.0
    assert round(evals.spearman([1, 2, 3], [3, 2, 1]), 3) == -1.0
    m = evals.confusion(["a", "b"], ["a", "a"], ["a", "b"])
    assert m == [[1, 0], [1, 0]]


def test_emotion_classifier_offline():
    import emo

    assert emo.classify("She wept and wept in grief.")[0] == "sad"
    assert emo.classify("He flew into a rage, furious.")[0] == "angry"
    assert emo.classify("The train left at nine.")[0] == "neutral"


def test_missing_job_404(client):
    assert client.get("/jobs/deadbeef/stream").status_code == 404


def test_missing_scene_404(client):
    assert client.get("/shares/nope").status_code == 404
    assert client.get("/export/deadbeefcafe").status_code == 404
    assert client.get("/export/../etc").status_code in (400, 404)


def test_job_status_recovery_endpoint(client):
    _, result = run_stage(client, "qc", {"text": HERO})
    jid = client.post("/qc", json={"text": HERO}).json()["job_id"]
    with client.stream("GET", f"/jobs/{jid}/stream") as r:
        for _ in r.iter_lines():
            pass
    status = client.get(f"/jobs/{jid}").json()
    assert status["status"] == "done"
    assert status["result"]["summary"]["verdict"] == "hold"


def test_stream_replay_after_completion(client):
    jid = client.post("/analyze", json={"text": HERO}).json()["job_id"]
    with client.stream("GET", f"/jobs/{jid}/stream") as r:
        for _ in r.iter_lines():
            pass
    got_result = False
    with client.stream("GET", f"/jobs/{jid}/stream") as r:
        for line in r.iter_lines():
            if line.startswith("event:") and "result" in line:
                got_result = True
    assert got_result


def test_cover_and_export_do_not_inflate_views(client):
    sid = client.post("/publish", json={"text": HERO}).json()["short_id"]
    v0 = client.get(f"/shares/{sid}").json()["view_count"]
    client.get(f"/shares/{sid}/cover.svg")
    client.get(f"/export/{sid}")
    v1 = client.get(f"/shares/{sid}").json()["view_count"]
    assert v1 == v0 + 1, "cover/export are asset reads and must not count as views"


def test_regenerate_unknown_line_404(client):
    r = client.post("/regenerate", json={"text": HERO, "line_id": "l99"})
    assert r.status_code == 404


def test_empty_text_does_not_crash(client):
    _, result = run_stage(client, "analyze", {"text": ""})
    StoryHealthReport(**result)


def test_oversized_text_rejected(client):
    huge = "word " * 200_000
    r = client.post("/analyze", json={"text": huge})
    assert r.status_code == 422, "oversized input should be rejected, not processed"


def test_regenerate_requires_line_id(client):
    r = client.post("/regenerate", json={"text": HERO})
    assert r.status_code == 422


def _load_gen_renders():
    import importlib.util
    from pathlib import Path

    path = Path(__file__).resolve().parent.parent / "scripts" / "gen_renders.py"
    spec = importlib.util.spec_from_file_location("gen_renders", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _slice_wav(gen, buf, tmp_path, name, t0, t1, sr=16000):
    import wave
    from array import array

    path = tmp_path / name
    gen._write(path, buf, normalize=not gen.SPEECH)
    with wave.open(str(path), "rb") as w:
        pcm = array("h")
        pcm.frombytes(w.readframes(w.getnframes()))
    out = tmp_path / f"slice-{name}"
    with wave.open(str(out), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm[int(t0 * sr) : int(t1 * sr)].tobytes())
    return out.read_bytes()


def test_render_generator_reproduces_demo_assets():
    """gen_renders is the renderer for the stand-in scenes only. It must build every file their manifest
    entries name, at the frame count the timeline implies, and must never be a candidate to overwrite a
    captured render it cannot reproduce.
    """
    import importlib.util
    from pathlib import Path

    import cache
    from scenes import SCENES

    spec = importlib.util.spec_from_file_location(
        "gen_renders", Path(__file__).resolve().parent.parent / "scripts" / "gen_renders.py"
    )
    gen = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(gen)

    stand_ins = gen._stand_in_entries()
    assert stand_ins, "the demo pair must still be generated here"
    captured = {s["slug"] for s in SCENES if s.get("capture", True)}
    for entry in stand_ins:
        assert entry["render"].removesuffix(".wav") not in captured, (
            "a captured render must never be a candidate for the stand-in generator"
        )

    plan = gen._plan()
    for entry in stand_ins:
        for field in ("render", "render_fixed"):
            assert entry[field] in plan, f"{entry[field]} is named by the manifest but never built"
        buf, frames = plan[entry["render"]]
        assert frames == len(buf) and frames == int(round(entry["duration_s"] * gen.SR)), (
            "the built length must be the length the manifest claims"
        )
        assert (cache.RENDERS_DIR / entry["render"]).exists()


def _mock_analysis():
    return StoryHealthReport(
        beats=[
            Beat(index=0, summary="A live-directed opening beat.", valence=-0.2, tension=0.6),
            Beat(index=1, summary="The turn lands.", valence=0.3, tension=0.7),
        ],
        cliffhanger=Cliffhanger(band="Strong", strength_0_100=80, rationale="LIVE-MOCK-MARKER", citations=["Zeigarnik 1927"]),
        confusion_hotspots=[],
        fix_suggestions=[FixSuggestion(target="ending", suggestion="Withhold the method.")],
        arc_name="Man in a Hole",
        hook_score_0_100=72,
    )


def _mock_script():
    return PerformanceScript(
        characters=[CharacterCast(name="Keeper", voice_id="live_voice_marker", casting_rationale="Weathered, deliberate.")],
        lines=[Line(id="l1", character="Keeper", text="The radio crackled.", emotion="fear", delivery="hushed", audio_tags=["(tense)"])],
        sfx_cues=[],
        music_cues=[],
    )


def test_analyze_live_path_uses_model(client, monkeypatch):
    import arcs
    import llm

    async def fake(**kwargs):
        return _mock_analysis()

    go_live(monkeypatch)
    monkeypatch.setattr(llm, "available", lambda: True)
    monkeypatch.setattr(llm, "complete_structured", fake)

    _, result = run_stage(client, "analyze", {"text": NOVEL})
    assert result["cliffhanger"]["rationale"] == "LIVE-MOCK-MARKER", "live model output must reach the result"
    assert "consistency" in result and "foreshadowing" in result, "deterministic stretch signals still attach on the live path"
    assert result["arc_name"] == result["consistency"]["arc"]
    assert result["arc_name"] in {*arcs.SHAPES, arcs.FLAT}


def test_live_fails_loudly_rather_than_quietly_serving_a_draft(client, monkeypatch):
    """There are two modes and no third. A live stage that cannot reach the model says so."""
    import llm

    async def boom(**kwargs):
        raise RuntimeError("simulated API outage")

    go_live(monkeypatch)
    monkeypatch.setattr(llm, "available", lambda: True)
    monkeypatch.setattr(llm, "complete_structured", boom)

    events, result = run_stage(client, "analyze", {"text": NOVEL}, allow_error=True)
    assert any(ev == "error" for ev, _ in events), "a failed live call must reach the client as a failure"
    assert "demo mode" in result["message"], "the error must name the way out"
    assert not any(ev == "result" for ev, _ in events), "no draft may be passed off as a live reading"
    sources = {p.get("source") for ev, p in events if ev == "progress"}
    assert sources == {"live"}, f"only two modes may ever be labelled, got {sources}"


def test_direct_live_path_casts_and_locks_voice(client, monkeypatch):
    import llm

    async def fake(**kwargs):
        return _mock_script()

    go_live(monkeypatch)
    monkeypatch.setattr(llm, "available", lambda: True)
    monkeypatch.setattr(llm, "complete_structured", fake)

    _, result = run_stage(client, "direct", {"text": NOVEL, "project_id": "live-proj"})
    cast = result["characters"][0]
    import tts_openai

    assert cast["voice_id"] in {v["voice_id"] for v in tts_openai.VOICES}, (
        "the renderer's voice list is fixed, so a directed id that is not in it must be resolved away"
    )
    locked = client.get("/voices", params={"project_id": "live-proj"}).json()
    assert locked.get("Keeper") == cast["voice_id"], "the resolved cast must persist through voice-lock"


def test_cast_is_recast_onto_voices_the_account_can_actually_render(client, monkeypatch):
    """An unconstrained Director invents voice_ids, which used to drop every live render to the local fallback
    silently.
    """
    import llm
    import tts_openai

    catalogue = [
        {"voice_id": "cat_one", "name": "George", "description": "George - warm storyteller"},
        {"voice_id": "cat_two", "name": "Sarah", "description": "Sarah - mature, reassuring"},
    ]

    async def fake(**kwargs):
        return _mock_script()

    async def fake_catalogue(*args, **kwargs):
        return catalogue

    go_live(monkeypatch)
    monkeypatch.setattr(llm, "available", lambda: True)
    monkeypatch.setattr(llm, "complete_structured", fake)
    monkeypatch.setattr(tts_openai, "catalogue", fake_catalogue)

    _, result = run_stage(client, "direct", {"text": NOVEL, "project_id": "recast-proj"})
    cast = result["characters"][0]
    assert cast["voice_id"] in {"cat_one", "cat_two"}, "a fabricated voice_id must never reach the renderer"
    assert "not available on this account" in cast["casting_rationale"]
    locked = client.get("/voices", params={"project_id": "recast-proj"}).json()
    assert locked.get("Keeper") == cast["voice_id"], "the resolved voice is what gets locked, not the invented one"


def test_recast_keeps_one_distinct_voice_per_character():
    """Voice distinctiveness is a Stage-3 check, so recasting must not collapse two characters onto one voice."""
    import tts_openai

    catalogue = [
        {"voice_id": "v1", "name": "George", "description": "warm"},
        {"voice_id": "v2", "name": "Sarah", "description": "mature"},
        {"voice_id": "v3", "name": "Laura", "description": "quirky"},
    ]
    cast = [
        {"name": "Helen", "voice_id": "made_up", "casting_rationale": "Frightened."},
        {"name": "Holmes", "voice_id": "also_fake", "casting_rationale": "Precise."},
        {"name": "Roylott", "voice_id": "v1", "casting_rationale": "Booming."},
    ]

    out = tts_openai.resolve_cast(cast, catalogue)
    ids = [c["voice_id"] for c in out]

    assert len(set(ids)) == len(ids), "two characters must never share a voice"
    assert dict(zip([c["name"] for c in out], ids))["Roylott"] == "v1", "a valid cast id is kept"
    kept = tts_openai.resolve_cast([{"name": "A", "voice_id": "alloy", "casting_rationale": ""}])
    assert kept[0]["voice_id"] == "alloy", "a real voice is kept when the cast is resolved against the built-in list"


def _hero_clip(name):
    from cache import RENDERS_DIR

    return (RENDERS_DIR / name).read_bytes()


def test_prosody_hears_the_flat_line_as_flat():
    """The 'delivered flat' critique must be acoustically true of the asset, not asserted."""
    import prosody

    flat = prosody.features(_hero_clip("speckled-band-l3-flat.wav"))
    directed = prosody.features(_hero_clip("speckled-band-l3-directed.wav"))

    assert prosody.measured_band(flat) == "low"
    assert prosody.measured_band(directed) == "high"
    assert directed["arousal"] > flat["arousal"] + 0.25, "flat vs directed must separate with margin"
    assert directed["f0_cv"] > flat["f0_cv"], "the directed take must carry more pitch movement"


def test_prosody_acoustic_leg_is_precision_first():
    import prosody

    flat, directed = _hero_clip("speckled-band-l3-flat.wav"), _hero_clip("speckled-band-l3-directed.wav")

    assert prosody.acoustic_leg("surprise", flat)[0] == "neutral"
    assert prosody.acoustic_leg("surprise", directed)[0] == "surprise"
    assert prosody.acoustic_leg("sad", directed)[0] == "sad"
    assert prosody.acoustic_leg("neutral", flat)[0] == "neutral"


def test_acoustic_leg_stays_acoustic_without_ser_weights():
    """Otherwise both 'independent' paths would be the same text classifier."""
    import asyncio

    import qc_live

    label, basis, arousal = asyncio.run(
        qc_live._acoustic_leg("surprise", "She said nothing at all.", _hero_clip("speckled-band-l3-flat.wav"), None)
    )
    assert basis == "prosody" and label == "neutral"
    assert arousal is not None and 0.0 <= arousal <= 1.0


def test_cached_reports_make_no_measurement_claim(client):
    _, report = run_stage(client, "qc", {"text": HERO})
    for check in report["line_checks"]:
        assert check["ser_basis"] is None and check["arousal"] is None, (
            "a cached report must not claim a measurement it did not take"
        )


def test_backends_expose_the_same_interface():
    """A method added to one backend and forgotten in another surfaces only as a 500 in whichever environment
    runs it.
    """
    import inspect

    import db

    reference = {
        name for name, fn in inspect.getmembers(db.SQLiteBackend, inspect.isfunction)
        if not name.startswith("_")
    }
    for backend in (db.PostgresBackend, db.MongoBackend):
        implemented = {
            name for name, fn in inspect.getmembers(backend, inspect.isfunction)
            if not name.startswith("_")
        }
        assert reference <= implemented, f"{backend.__name__} is missing {sorted(reference - implemented)}"
        for name in reference:
            ref_args = list(inspect.signature(getattr(db.SQLiteBackend, name)).parameters)
            got_args = list(inspect.signature(getattr(backend, name)).parameters)
            assert ref_args == got_args, f"{backend.__name__}.{name} signature drifted: {got_args} != {ref_args}"


def test_postgres_backend_selected_by_env(monkeypatch, tmp_path):
    import config
    import db

    monkeypatch.setenv("DB_BACKEND", "lakebase")
    monkeypatch.setenv("POSTGRES_URI", "postgresql://user:pw@example-lakebase:5432/studiocast")
    config.get_settings.cache_clear()
    db.get_db.cache_clear()
    try:
        assert isinstance(db.get_db(), db.PostgresBackend), "lakebase must resolve to the Postgres backend"
    finally:
        config.get_settings.cache_clear()
        db.get_db.cache_clear()


def test_catalog_rollup_and_rollup_parquet(client, monkeypatch):
    """Per-render QC must roll up into a catalog view, and the export must ship both tables."""
    import main

    monkeypatch.setattr(main.settings, "admin_key", "test-admin-key")
    run_stage(client, "qc", {"text": HERO})
    run_stage(client, "qc", {"text": NOVEL})

    catalog = client.get("/metrics/catalog", headers={"x-admin-key": "test-admin-key"})
    assert catalog.status_code == 200, catalog.text
    data = catalog.json()
    assert data["renders"] >= 1
    assert data["held"] >= 1, "the hero render holds, so the catalog must show a held render"
    assert 0.0 <= data["publish_rate"] <= 1.0
    assert data["lines_total"] >= data["lines_flagged"]
    detail = data["renders_detail"][0]
    assert {"render_id", "verdict", "lines_total", "emotion_agreement_rate", "lufs", "loudness_in_spec"} <= set(detail)

    export = client.post("/metrics/export", headers={"x-admin-key": "test-admin-key"})
    assert export.status_code == 200, export.text
    out = export.json()
    assert out["rollup_rows"] >= 1 and out["rollup_path"].endswith(".parquet")

    from pathlib import Path

    assert Path(out["rollup_path"]).exists()


def test_repeat_export_does_not_crash_the_process():
    """pyarrow must stay a main-thread import: lazily imported on a worker thread, a later export from another
    thread segfaults.
    """
    import sys

    import metrics  # noqa: F401

    assert "pyarrow" in sys.modules, "pyarrow must be imported on the main thread, not lazily"
    assert "pyarrow.parquet" in sys.modules, "pyarrow.parquet must be imported eagerly too"


def test_local_tts_seam_mirrors_the_render_contract():
    """The offline renderer must be a drop-in, or the wifi-death fallback fails when it matters."""
    import inspect

    import tts_local
    import tts_openai

    assert tts_local.available() is False, "no local weights installed here; must report honestly"
    assert tts_local.backend_name() is None
    assert list(inspect.signature(tts_openai.render_script).parameters) == list(
        inspect.signature(tts_local.render_script).parameters
    ), "render_script signatures must match so qc_live can swap renderers"


def test_render_scene_returns_none_when_no_renderer_exists():
    import asyncio

    import qc_live

    assert qc_live.can_render() is False
    assert asyncio.run(qc_live.render_scene({"characters": [], "lines": []}, "x")) is None


def test_dev_token_cannot_be_forged_with_the_published_secret(client, monkeypatch):
    """If the shipped placeholder signed real tokens, anyone who read the repo could mint one for any user id."""
    import jwt

    import auth
    import config

    monkeypatch.setenv("AUTH_DEV_SECRET", auth.PLACEHOLDER_DEV_SECRET)
    config.get_settings.cache_clear()
    auth._dev_secret.cache_clear()
    try:
        assert auth.get_settings().auth_dev_secret == auth.PLACEHOLDER_DEV_SECRET
        assert auth._dev_secret() != auth.PLACEHOLDER_DEV_SECRET, "placeholder must not sign tokens"

        forged = jwt.encode(
            {"sub": "victim_user", "email": "a@b.com", "exp": int(time.time()) + 3600},
            auth.PLACEHOLDER_DEV_SECRET,
            algorithm="HS256",
        )
        with pytest.raises(auth.AuthError):
            auth.verify_token(forged)

        real = auth.mint_dev_token("real_user", "a@b.com")
        assert auth.verify_token(real)["sub"] == "real_user", "a token this process minted must work"

        assert client.get("/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401
    finally:
        config.get_settings.cache_clear()
        auth._dev_secret.cache_clear()


def test_expired_unsigned_and_incomplete_tokens_are_rejected():
    import jwt

    import auth

    auth._dev_secret.cache_clear()
    try:
        secret = auth._dev_secret()
        for label, token in (
            ("expired", jwt.encode({"sub": "u", "exp": int(time.time()) - 3600}, secret, algorithm="HS256")),
            ("no exp", jwt.encode({"sub": "u"}, secret, algorithm="HS256")),
            ("no sub", jwt.encode({"exp": int(time.time()) + 3600}, secret, algorithm="HS256")),
            ("unsigned", jwt.encode({"sub": "u", "exp": int(time.time()) + 3600}, key="", algorithm="none")),
        ):
            with pytest.raises(auth.AuthError):
                auth.verify_token(token)
                raise AssertionError(f"{label} token was accepted")
    finally:
        auth._dev_secret.cache_clear()


def test_two_subscribers_each_see_the_whole_stream():
    """A single queue split events between subscribers; each must now get the full stage."""
    import asyncio

    from jobs import Job, JobStore

    async def scenario():
        store = JobStore()
        job = Job(id="j1", stage="analyze")

        async def collect():
            return [frame async for frame in store.stream(job)]

        first = asyncio.create_task(collect())
        second = asyncio.create_task(collect())
        await asyncio.sleep(0)

        for i in range(3):
            await store.emit(job, "beat", {"index": i})
        await store.finish(job, {"ok": True})
        return await asyncio.gather(first, second)

    a, b = asyncio.run(scenario())
    for frames in (a, b):
        body = "".join(frames)
        assert body.count("event: beat") == 3, f"subscriber lost beats: {body}"
        assert "event: result" in body
    assert a == b, "concurrent subscribers must see identical streams"


def test_late_subscriber_replays_the_whole_stage_not_just_the_result():
    """A client that drops mid-stream used to recover only the final result."""
    import asyncio

    from jobs import Job, JobStore

    async def scenario():
        store = JobStore()
        job = Job(id="j2", stage="analyze")
        for i in range(2):
            await store.emit(job, "beat", {"index": i})
        await store.finish(job, {"ok": True})
        return [frame async for frame in store.stream(job)]

    frames = "".join(asyncio.run(scenario()))
    assert frames.count("event: beat") == 2, "the replay must include the beats, not only the result"
    assert "event: result" in frames


def test_r2_upload_is_bounded_and_degrades_to_local():
    """Publish awaits the upload, so a slow blob store must not stall the publish beat."""
    import asyncio

    import storage

    async def scenario():
        def hangs():
            time.sleep(5)
            return "https://never"

        original = storage.UPLOAD_CEILING_S
        storage.UPLOAD_CEILING_S = 0.2
        try:
            started = time.perf_counter()
            result = await storage._bounded(hangs, "renders/x.wav")
            return result, time.perf_counter() - started
        finally:
            storage.UPLOAD_CEILING_S = original

    result, elapsed = asyncio.run(scenario())
    assert result is None, "a timed-out upload must degrade to the local render, not raise"
    assert elapsed < 2.0, f"the ceiling did not bound the call ({elapsed:.2f}s)"


def test_r2_client_carries_timeouts_and_bounded_retries():
    import storage

    assert storage.CONNECT_TIMEOUT_S <= 10 and storage.READ_TIMEOUT_S <= 30
    assert storage.MAX_ATTEMPTS <= 3, "boto3's default retry count would multiply the stall"


def test_failing_upload_does_not_break_publish(client, monkeypatch):
    import pipeline
    import storage

    async def boom(*args, **kwargs):
        raise RuntimeError("R2 outage")

    monkeypatch.setattr(storage, "available", lambda: True)
    monkeypatch.setattr(storage, "upload_file", boom)
    monkeypatch.setattr(storage, "upload_bytes", boom)

    published = client.post("/publish", json={"text": HERO})
    assert published.status_code == 200, "publish must survive a dead blob store"
    scene = client.get(f"/shares/{published.json()['short_id']}").json()
    assert scene["render"], "the local render must still be served"
    assert not scene.get("render_url"), "no remote URL should be claimed when the upload failed"


def _flagged_report():
    return {
        "line_checks": [
            {"line_id": "l1", "transcript_match": True, "wer": 0.0, "directed_emotion": "fear",
             "detected_emotion": "fear", "ser_emotion": "fear", "audiollm_emotion": "fear",
             "emotion_agreement": True, "wpm": 140.0, "ser_basis": "prosody",
             "audiollm_basis": "text", "arousal": 0.55},
            {"line_id": "l2", "transcript_match": True, "wer": 0.0, "directed_emotion": "surprise",
             "detected_emotion": "neutral", "ser_emotion": "neutral", "audiollm_emotion": "neutral",
             "emotion_agreement": False, "wpm": 132.0, "ser_basis": "prosody",
             "audiollm_basis": "text", "arousal": 0.19},
        ],
        "flags": [{"line_id": "l2", "type": "emotion", "detail": "flat", "severity": "medium"}],
        "summary": {"verdict": "hold", "reasons": ["emotion mismatch"], "flagged_line_ids": ["l2"]},
        "lufs": -16.2,
    }


def _stakes_analysis(tension, cliffhanger=True):
    return {
        "beats": [
            {"index": 0, "summary": "open", "valence": -0.2, "tension": tension},
            {"index": 1, "summary": "turn", "valence": 0.1, "tension": tension},
        ],
        "cliffhanger": {"band": "Strong", "present": cliffhanger, "strength_0_100": 80,
                        "rationale": "withheld", "citations": []},
    }


def test_producer_blocks_a_defect_on_a_high_stakes_beat():
    import asyncio

    import producer

    verdict = asyncio.run(producer.decide(_flagged_report(), _stakes_analysis(tension=0.9)))
    assert verdict.decision == "regenerate"
    assert verdict.regenerate_line_ids == ["l2"]
    assert verdict.overruled_rule is False
    assert "l2" in verdict.reasoning


def test_producer_overrules_the_rule_on_a_low_stakes_beat():
    """The same defect must resolve differently when the beat is not carrying weight, and it has to come from
    the data.
    """
    import asyncio

    import producer

    verdict = asyncio.run(
        producer.decide(_flagged_report(), _stakes_analysis(tension=0.15, cliffhanger=False))
    )
    assert verdict.decision == "publish"
    assert verdict.overruled_rule is True, "it must declare that it departed from the rule"
    assert "overruling" in verdict.reasoning.lower()
    assert verdict.regenerate_line_ids == []


def test_producer_holds_when_it_cannot_judge_the_stakes():
    import asyncio

    import producer

    verdict = asyncio.run(producer.decide(_flagged_report(), None))
    assert verdict.decision == "regenerate", "with no story context the safe move is to block"
    assert verdict.overruled_rule is False


def test_producer_never_claims_to_have_heard_the_audio():
    import producer

    evidence = producer._evidence(_flagged_report(), _stakes_analysis(tension=0.9))
    assert "arousal" in evidence["flagged_lines"][0]
    assert "render" not in evidence and "timeline" not in evidence, (
        "the Producer reasons over measurements only; handing it audio would invite the claim"
    )
    assert "not heard the audio" in producer.PRODUCER_INSTRUCTIONS


def test_the_two_cached_scenes_resolve_the_same_defect_differently(client):
    """The demo moment, end to end. Nothing about the contrast is stored in either fixture."""
    _, hero = run_stage(client, "qc", {"text": HERO})
    _, overrule = run_stage(client, "qc", {"text": OVERRULE})

    for report in (hero, overrule):
        assert report["summary"]["verdict"] == "hold"
        assert len(report["summary"]["flagged_line_ids"]) == 1

    assert hero["producer"]["decision"] == "regenerate"
    assert hero["producer"]["overruled_rule"] is False

    assert overrule["producer"]["decision"] == "publish"
    assert overrule["producer"]["overruled_rule"] is True
    assert "overruling" in overrule["producer"]["reasoning"].lower()
    assert overrule["producer"]["regenerate_line_ids"] == []


def test_the_overrule_scene_is_a_full_cached_scene(client):
    _, result = run_stage(client, "qc", {"text": OVERRULE})
    qc = QCReport(**result)
    assert qc.render in ("red-headed-league.wav", "red-headed-league-mixed.wav")
    assert qc.dialogue == "red-headed-league.wav"
    assert len(qc.timeline) == len(qc.line_checks) == 4
    assert qc.voice_distinctiveness and qc.pronunciation

    _, script = run_stage(client, "direct", {"text": OVERRULE})
    assert [c["name"] for c in script["characters"]] == ["Watson", "Merryweather", "Holmes"]

    published = client.post("/publish", json={"text": OVERRULE})
    assert published.status_code == 200
    scene = client.get(f"/shares/{published.json()['short_id']}").json()
    assert scene["title"].startswith("The Red-Headed League")


def test_qc_stage_streams_a_producer_verdict(client):
    events, report = run_stage(client, "qc", {"text": HERO})
    assert report["producer"], "the QC stage must return a release decision"
    assert report["producer"]["basis"] == "policy", "a deterministic decision must be labelled policy, not a model"
    assert any(ev == "producer" for ev, _ in events), "the verdict must reach the UI as its own event"
    assert report["producer"]["decision"] in {"publish", "hold", "regenerate"}


def test_producer_decision_lands_in_the_flywheel_and_catalog(client):
    run_stage(client, "qc", {"text": HERO})
    summary = client.get("/metrics/summary").json()
    assert "producer_decision" in summary["by_check"], "the decision must be a flywheel event"

    catalog = client.get("/metrics/catalog").json()
    assert catalog["producer_decisions"], "catalog must roll up producer decisions"
    detail = catalog["renders_detail"][0]
    assert detail["producer_decision"] and detail["producer_basis"] == "policy"


def test_publish_meters_usage_only_for_a_signed_in_user(client):
    """The plan page may only show counts the API actually recorded."""
    import auth

    headers = {"Authorization": f"Bearer {auth.mint_dev_token('dev_meter', 'meter@example.com')}"}

    assert client.post("/publish", json={"text": HERO}).status_code == 200
    usage = client.get("/dashboard", headers=headers).json()["usage"]
    assert usage["events"] == 0, "an unauthenticated publish must be attributed to nobody"
    assert usage["by_kind"] == {} and usage["rendered_seconds"] == 0.0

    assert client.post("/publish", json={"text": HERO}, headers=headers).status_code == 200
    usage = client.get("/dashboard", headers=headers).json()["usage"]
    assert usage["by_kind"] == {"publish": 1}, usage
    assert usage["measured_renders"] == 1 and usage["unmeasured_renders"] == 0
    assert usage["rendered_seconds"] == 11.5, "the recorded length must be the measured one"

    assert client.post("/publish", json={"text": OVERRULE}, headers=headers).status_code == 200
    usage = client.get("/dashboard", headers=headers).json()["usage"]
    assert usage["by_kind"] == {"publish": 2}, "the log is append-only: one event per publish"
    assert usage["rendered_seconds"] == 25.7


def test_an_unmeasured_publish_is_counted_but_left_out_of_the_minutes(client):
    import auth

    headers = {"Authorization": f"Bearer {auth.mint_dev_token('dev_unmeasured', 'u@example.com')}"}
    assert client.post("/publish", json={"text": "A scene nobody rendered."}, headers=headers).status_code == 200

    usage = client.get("/dashboard", headers=headers).json()["usage"]
    assert usage["by_kind"] == {"publish": 1}
    assert usage["measured_renders"] == 0, "no render, so no length may be claimed"
    assert usage["unmeasured_renders"] == 1, "the page must be able to name what it excluded"
    assert usage["rendered_seconds"] == 0.0


def test_dev_login_records_a_sign_in(client):
    login = client.post("/auth/dev-login", json={"email": "signin@example.com", "name": "Signed"})
    assert login.status_code == 200, login.text
    headers = {"Authorization": f"Bearer {login.json()['token']}"}

    usage = client.get("/dashboard", headers=headers).json()["usage"]
    assert usage["by_kind"] == {"sign_in": 1}
    assert usage["since"] > 0 and usage["events"] == 1


def test_all_access_window_opens_every_feature_and_closes_on_its_date():
    """The launch window is the only switch; the day it lapses the same call falls back to the plan matrix."""
    import datetime

    import entitlements

    during, after = datetime.date(2026, 7, 29), datetime.date(2026, 8, 1)
    assert entitlements.active(during) and not entitlements.active(after)
    assert entitlements.entitled("export", "free", during), "the window opens every feature"
    assert not entitlements.entitled("export", "free", after), "the plan matrix takes over"
    assert entitlements.entitled("export", "creator", after)
    assert entitlements.window(during)["all_access"] is True
    assert entitlements.window(during)["until"] == "2026-07-30"


def test_export_is_closed_when_no_admin_key_is_configured(client):
    """require_admin is a no-op without a key so the public read panels keep working. Applying that
    to the export meant anyone on the public URL could write parquet into the app's filesystem."""
    assert client.get("/metrics/summary").status_code == 200
    r = client.post("/metrics/export")
    assert r.status_code == 403 and "ADMIN_KEY" in r.json()["detail"]


def test_human_accept_and_reject_land_in_the_flywheel_and_survive_replay(client):
    """Regeneration was the only human action recorded, so "every flag and every accept or reject"
    was a claim the flywheel did not back. Reviewer rows also carry acted_by='reviewer', so the
    per-render pipeline wipe that keeps replays honest must not delete them."""
    run_stage(client, "qc", {"text": HERO})
    for action in ("accepted_flag", "rejected_flag"):
        r = client.post("/qc/feedback", json={"text": HERO, "line_id": "l3", "action": action})
        assert r.status_code == 200 and r.json()["recorded"] == action

    assert client.post(
        "/qc/feedback", json={"text": HERO, "line_id": "l99", "action": "accepted_flag"}
    ).status_code == 404

    by_action = client.get("/metrics/summary").json()["by_action"]
    assert by_action.get("accepted_flag") == 1 and by_action.get("rejected_flag") == 1

    run_stage(client, "qc", {"text": HERO})
    after = client.get("/metrics/summary").json()["by_action"]
    assert after.get("accepted_flag") == 1, "a QC replay must not wipe the reviewer's own rows"


def test_dead_air_and_proper_noun_cer_are_measured_not_assumed():
    """Two named Stage-3 checks that had no implementation: silence was never measured anywhere, and
    asr.cer had zero callers. Both stay None or absent when there is nothing to measure."""
    import asr
    import ipa
    import qc_live

    assert ipa.proper_nouns("Holmes met Dracula") == ["Holmes", "Dracula"]
    assert asr.cer("Holmes", "Holmes") == 0.0
    assert asr.cer("Holmes", "Homes") > 0.0
    assert asr.cer("Holmes", "") == 1.0, "a name the transcript never returned is a full error"

    assert qc_live._nearest("i am at my homes end", ["Holmes"]) == ["homes"]
    assert "silence" in QCFlag.model_fields["type"].annotation.__args__


def test_job_store_evicts_stale_jobs_and_caps_the_event_log():
    """TTL eviction, the MAX_JOBS floor and the per-job event cap were code-correct and untested, so
    nothing stopped a refactor from turning the store into an unbounded leak."""
    import jobs

    store = jobs.JobStore()

    finished = store.create("qc")
    finished.finished_at = time.time() - jobs.JOB_TTL_S - 1
    running = store.create("qc")
    assert store.get(finished.id) is None, "a job past its TTL is evicted on the next create"
    assert store.get(running.id) is not None, "an unfinished job is never evicted on age"

    store2 = jobs.JobStore()
    kept = []
    for i in range(jobs.MAX_JOBS + 5):
        j = store2.create("qc")
        j.finished_at = time.time() + i
        kept.append(j)
    store2.create("qc")
    assert len(store2._jobs) <= jobs.MAX_JOBS + 1
    assert store2.get(kept[-1].id) is not None, "the oldest finished jobs go first"

    job = jobs.JobStore().create("analyze")
    for i in range(jobs.MAX_EVENTS_PER_JOB + 10):
        jobs.JobStore._publish(jobs.JobStore(), job, {"n": i})
    assert len(job.events) == jobs.MAX_EVENTS_PER_JOB, "the log is capped, not unbounded"
    assert job.dropped_events == 10, "and it counts what it dropped instead of lying"


def test_stream_sends_a_heartbeat_so_a_proxy_does_not_time_out_a_quiet_job():
    """Without the keep-alive comment a slow stage looks dead to an intermediary."""
    from pathlib import Path

    import jobs

    assert jobs.STREAM_IDLE_S > 0
    source = Path(jobs.__file__).read_text()
    assert ": keep-alive" in source, "SSE heartbeat must be a comment frame, not a data event"


def test_mode_is_one_switch_and_live_needs_a_key(client, monkeypatch):
    """MODE is the whole control surface. Live without a key is not live, so it reads demo rather than
    failing every stage.
    """
    import config

    assert client.get("/mode").json()["mode"] == "demo"
    assert client.get("/health").json()["mode"] == "demo"

    monkeypatch.setattr(config.get_settings(), "mode", "live")
    assert config.mode() == "demo", "live without a key is not live"

    monkeypatch.setattr(config.get_settings(), "openai_api_key", "test-key")
    assert config.mode() == "live"
    assert client.get("/mode").json()["mode"] == "live"


def test_demo_paces_its_stream_and_live_waits_for_nothing(monkeypatch):
    """A cached run that dumps whole does not read as a pipeline. Live is paced by its own calls."""
    import pipeline
    from config import get_settings

    monkeypatch.setattr(get_settings(), "demo_pace_scale", 1.0)
    assert pipeline._pace("analyze", 3) == pytest.approx(pipeline.DEMO_PACE_S["analyze"] / 3)
    assert sum(pipeline._pace(s, 1) for s in pipeline.DEMO_PACE_S) >= 30.0

    go_live(monkeypatch)
    assert all(pipeline._pace(s, 3) == 0.0 for s in pipeline.DEMO_PACE_S)


def test_the_plan_may_only_select_from_fixed_routines():
    """A planned step the pipeline cannot run must be dropped before execution, never attempted."""
    import orchestrator
    from schemas import PlanStep, ProducerPlan

    plan = ProducerPlan(
        steps=[
            PlanStep(routine="story_analysis", depth="full", why="dialogue heavy"),
            PlanStep(routine="invent_a_new_agent", depth="full", why="hallucinated"),
            PlanStep(routine="story_analysis", depth="light", why="duplicate"),
            PlanStep(routine="audience_panel", depth="skip", why="not divisive"),
        ],
        rationale="test",
    )
    kept = orchestrator._sanitise(plan)
    assert [s.routine for s in kept.steps] == ["story_analysis", "audience_panel"]
    assert orchestrator.runs(kept, "story_analysis")
    assert not orchestrator.runs(kept, "audience_panel"), "a skipped routine must not run"
    assert orchestrator.runs(None, "audience_panel"), "no plan means the linear pipeline runs everything"


def test_both_flagged_features_are_off_until_asked_for():
    """Neither addition may change a default run, so the demo path is what it was. Asserted against the
    declared defaults, because a developer's .env may legitimately turn one on.
    """
    import audience
    import llm
    import orchestrator
    from config import Settings, get_settings

    fields = Settings.model_fields
    assert fields["audience_panel"].default is False
    assert fields["producer_orchestrator"].default is False
    assert fields["qc_report_card"].default is False
    assert fields["series_library"].default is False
    settings = get_settings()
    assert audience.enabled() == (settings.audience_panel and llm.available())
    assert orchestrator.enabled() == (settings.producer_orchestrator and llm.available())


def test_the_series_library_is_absent_until_its_flag_is_on(client, monkeypatch):
    """A flag off must leave no surface at all, not an empty one."""
    import series
    from config import get_settings

    monkeypatch.setattr(get_settings(), "series_library", False, raising=False)
    assert not series.enabled()
    assert client.get("/series").status_code == 404
    assert client.post("/series", json={"title": "Holmes"}).status_code == 404


def test_a_series_holds_ordered_chapters_and_autosave_restores_them(client, monkeypatch):
    """Autosave is the whole point of the library: leaving and returning must lose nothing."""
    import series
    from config import get_settings

    monkeypatch.setattr(get_settings(), "series_library", True, raising=False)
    assert series.enabled()

    made = client.post("/series", json={"title": "The Adventures of Sherlock Holmes", "genre": "mystery"})
    assert made.status_code == 200
    sid = made.json()["id"]

    first = client.put(f"/series/{sid}/chapters", json={"title": "A Scandal", "source_text": "To Sherlock..."})
    second = client.put(f"/series/{sid}/chapters", json={"title": "Speckled Band", "source_text": "Helen..."})
    assert [c.status_code for c in (first, second)] == [200, 200]
    assert [first.json()["chapter_index"], second.json()["chapter_index"]] == [0, 1], "chapters keep their order"

    edited = client.put(
        f"/series/{sid}/chapters",
        json={"id": first.json()["id"], "source_text": "To Sherlock Holmes she is always the woman."},
    )
    assert edited.status_code == 200

    detail = client.get(f"/series/{sid}").json()
    assert detail["series"]["title"] == "The Adventures of Sherlock Holmes"
    assert [c["title"] for c in detail["chapters"]] == ["A Scandal", "Speckled Band"]
    assert detail["chapters"][0]["source_text"].endswith("always the woman."), "the edit survived the round trip"
    assert {c["status"] for c in detail["chapters"]} == {"draft"}, "nothing is published until it is"

    assert client.get(f"/series/{sid}/cover.svg").status_code == 200
    assert client.get("/series/nope").status_code == 404


def test_the_report_card_never_reports_clean_on_a_measurement_it_lacks():
    """The card is derived, so an absent measurement has to survive as not_measured."""
    import reportcard

    bare = {"line_checks": [], "flags": [], "timeline": [], "voice_consistency": [], "pronunciation": [],
            "lufs": None}
    rows = {r["category"]: r for r in reportcard.build(bare)}
    assert [*rows] == ["Emotion", "Pronunciation", "Continuity", "Pacing", "Loudness"], "fixed category order"
    assert {r["status"] for r in rows.values()} == {"not_measured"}, (
        "with nothing measured, no category may claim clean"
    )

    quiet = dict(bare, lufs=-27.4, timeline=[{"line_id": "L1"}])
    built = {r["category"]: r for r in reportcard.build(quiet)}
    assert built["Loudness"]["status"] == "flagged"
    assert "-27.4 LUFS" in built["Loudness"]["findings"][0], "the card quotes the number it measured"
    assert built["Pacing"]["status"] == "clean"


def test_the_report_card_states_a_basis_only_when_both_paths_recorded_one():
    """A cached fixture asserts no basis, so the card must not label it dual-path."""
    import reportcard

    check = {"line_id": "L1", "directed_emotion": "angry", "detected_emotion": "neutral",
             "ser_basis": None, "audiollm_basis": None}
    flag = {"line_id": "L1", "type": "emotion", "detail": "directed angry, heard neutral", "severity": "high"}
    base = {"flags": [flag], "timeline": [], "voice_consistency": [], "pronunciation": [], "lufs": None}

    row = reportcard.build(dict(base, line_checks=[check]))[0]
    assert row["status"] == "flagged"
    assert "directed: angry · delivered: neutral" in row["findings"][0]
    assert "dual-path" not in row["findings"][0], "no basis was recorded, so none may be claimed"

    heard = dict(check, ser_basis="model", audiollm_basis="audio_llm")
    row = reportcard.build(dict(base, line_checks=[heard]))[0]
    assert "dual-path agreement" in row["findings"][0], "both paths recorded a basis, so say so"


def test_the_panel_reports_where_its_listeners_disagree():
    """Agreement tells a writer nothing. The split is the finding, so it must be surfaced."""
    import audience
    from schemas import PersonaReaction

    def r(persona, engagement):
        return PersonaReaction(persona=persona, engagement=engagement, confusion_points=[], reaction="x")

    assert audience._disagreement([r("a", "high"), r("b", "high")]) is None
    split = audience._disagreement([r("serial", "high"), r("purist", "low")])
    assert split and "serial" in split and "purist" in split


def test_the_render_generator_stays_importable_without_the_app():
    """CI runs gen_renders on a bare interpreter with no venv, so a single app import breaks the job.

    It imported `cache` for one hash helper, which pulls config and therefore pydantic, and the deploy
    failed on ModuleNotFoundError before a render was built.
    """
    import ast
    from pathlib import Path

    api = Path(__file__).resolve().parent.parent
    script = api / "scripts" / "gen_renders.py"
    local = {p.stem for p in api.glob("*.py")}
    allowed = {"scenes"}

    tree = ast.parse(script.read_text())
    imported = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            imported.update(a.name.split(".")[0] for a in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            imported.add(node.module.split(".")[0])

    offenders = sorted((imported & local) - allowed)
    assert not offenders, (
        f"gen_renders imports {offenders} from the app; CI runs it with no dependencies installed. "
        f"Only {sorted(allowed)} is safe, because it is a plain data module."
    )

    import scenes

    assert not [n for n in ast.walk(ast.parse(Path(scenes.__file__).read_text()))
                if isinstance(n, (ast.Import, ast.ImportFrom))], "scenes.py must stay import-free"


def test_demo_mode_reaches_no_network_seam(monkeypatch):
    """Demo says nothing is called. Blob offload and tracking are credential-gated, so they need the mode
    gate too or a configured deploy silently calls out on the cached path.
    """
    import pipeline
    import storage
    import tracking
    from config import get_settings

    monkeypatch.setattr(get_settings(), "mlflow_tracking_uri", "http://tracking.invalid")
    monkeypatch.setattr(get_settings(), "r2_account_id", "acct")
    monkeypatch.setattr(get_settings(), "r2_access_key_id", "key")
    monkeypatch.setattr(get_settings(), "r2_secret_access_key", "secret")
    monkeypatch.setattr(get_settings(), "r2_bucket", "bucket")

    assert storage.available(), "the credentials themselves must still read as present"
    assert not tracking.available(), "demo mode must not log to MLflow"

    source = inspect.getsource(pipeline.publish)
    assert 'mode() == "live" and storage.available()' in source, (
        "publish must gate blob offload on the mode, not on the credentials alone"
    )
