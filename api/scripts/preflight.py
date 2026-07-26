"""Demo doctor: runs the sacred path in-process with no network and prints a board.

    uv run python scripts/preflight.py [--strict]

CRITICAL failures exit non-zero. Live seams are reported but never fatal. Secrets are never printed.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import shutil
import sys
from contextlib import ExitStack
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

GREEN, RED, YELLOW, DIM, BOLD, RESET = "\033[32m", "\033[31m", "\033[33m", "\033[2m", "\033[1m", "\033[0m"

results: list[tuple[str, bool, bool]] = []

from scenes import SCENES  # noqa: E402

HERO_TEXT = SCENES[0]["text"]
OVERRULE_TEXT = SCENES[1]["text"]


def check(label: str, critical: bool = True):
    def run(fn):
        try:
            detail = fn()
            ok = True
        except Exception as exc:
            detail, ok = f"{type(exc).__name__}: {exc}", False
        results.append((label, ok, critical))
        mark = f"{GREEN}✓{RESET}" if ok else (f"{RED}✗{RESET}" if critical else f"{YELLOW}○{RESET}")
        print(f"  {mark} {label:<42} {DIM}{detail}{RESET}")
        return fn

    return run


def section(title: str) -> None:
    print(f"\n{BOLD}{title}{RESET}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--strict", action="store_true", help="treat missing live seams as failures")
    args = ap.parse_args()
    logging.disable(logging.INFO)

    import config
    from config import get_settings

    configured_mode = config.mode()
    get_settings().mode = "demo"
    get_settings().demo_pace_scale = 0.0

    print(f"{BOLD}StudioCast preflight{RESET}  {DIM}(sacred path runs offline; live seams are optional){RESET}")

    section("Toolchain")

    @check("python >= 3.12")
    def _():
        assert sys.version_info >= (3, 12), sys.version
        return ".".join(map(str, sys.version_info[:3]))

    @check("ffmpeg resolves (mix, LUFS, mp3 export)", critical=False)
    def _():
        import audiomix

        exe = audiomix.binary()
        assert exe, "no system binary and no bundled wheel — mix/LUFS/mp3 degrade to WAV"
        return f"{audiomix.source()} · {exe}"

    @check("the resolved ffmpeg carries every filter we call", critical=False)
    def _():
        import subprocess

        import audiomix

        exe = audiomix.binary()
        assert exe, "nothing to inspect"
        filters = subprocess.run(
            [exe, "-hide_banner", "-filters"], capture_output=True, text=True, timeout=60
        ).stdout
        missing = [f for f in ("loudnorm", "sidechaincompress", "amix", "aloop") if f not in filters]
        assert not missing, f"stripped build — missing {missing}"
        encoders = subprocess.run(
            [exe, "-hide_banner", "-encoders"], capture_output=True, text=True, timeout=60
        ).stdout
        mp3 = "libmp3lame" in encoders
        return "loudnorm · sidechaincompress · amix · aloop" + (" · libmp3lame" if mp3 else " · no mp3 encoder")

    @check("node + pnpm (frontend)", critical=False)
    def _():
        node, pnpm = shutil.which("node"), shutil.which("pnpm")
        assert node and pnpm, f"node={bool(node)} pnpm={bool(pnpm)}"
        return "present"

    section("Demo assets")
    from cache import RENDERS_DIR, load_manifest

    manifest = load_manifest()

    @check("manifest holds the hero chapter under its content hash")
    def _():
        from cache import key

        assert manifest.get("entries"), "no entries in manifest"
        for label, text in (("hero", HERO_TEXT), ("overrule scene", OVERRULE_TEXT)):
            assert key(text) in manifest["entries"], (
                f"the {label} chapter text has drifted from its cached entry — that paste would "
                "fall through to the generic offline path"
            )
        missing = [e["title"] for e in manifest["entries"].values() if not e.get("text")]
        assert not missing, (
            f"{missing} carry no source text, so GET /scenes drops them and the console picker "
            "cannot offer the scene at all"
        )
        return f"{len(manifest['entries'])} entries · hero {key(HERO_TEXT)[:12]}"

    @check("every referenced render exists on disk")
    def _():
        names = set()
        for entry in manifest["entries"].values():
            for field in ("render", "render_fixed"):
                if entry.get(field):
                    names.add(entry[field])
            qc = entry.get("qc") or {}
            if qc.get("render"):
                names.add(qc["render"])
            ab = (qc.get("ab_demo") or {}) if isinstance(qc, dict) else {}
            for field in ("flat_render", "directed_render"):
                if ab.get(field):
                    names.add(ab[field])
        missing = sorted(n for n in names if not (RENDERS_DIR / n).exists())
        assert not missing, f"missing {missing} — rebuild with scripts/gen_renders.py"
        return f"{len(names)} file(s), {sum((RENDERS_DIR / n).stat().st_size for n in names) // 1024} KB"

    @check("the bed and SFX bank the mixer looks for exists", critical=False)
    def _():
        import music
        import sfxmatch
        from config import get_settings

        root = get_settings().assets_dir
        assert root, "ASSETS_DIR unset: the mix stays dialogue-only (set it to hear a bed)"
        base = Path(root) if Path(root).is_absolute() else ROOT / root
        missing = [n for n in (*music.BEDS, *sfxmatch.BANK) if not (base / n).exists()]
        assert not missing, f"missing {missing} — rebuild with scripts/gen_assets.py"
        kb = sum((base / n).stat().st_size for n in (*music.BEDS, *sfxmatch.BANK)) // 1024
        return f"{len(music.BEDS)} beds + {len(sfxmatch.BANK)} sfx, {kb} KB"

    @check("renders are 16-bit 16 kHz mono PCM")
    def _():
        import wave

        seen = set()
        for wav in sorted(RENDERS_DIR.glob("*.wav")):
            with wave.open(str(wav), "rb") as w:
                seen.add((w.getframerate(), w.getsampwidth(), w.getnchannels()))
        assert seen == {(16000, 2, 1)}, f"unexpected formats: {seen}"
        return "uniform"

    section("Sacred path (offline, in-process)")
    from fastapi.testclient import TestClient

    import main as api_main

    stack = ExitStack()
    client = stack.enter_context(TestClient(api_main.app))
    stages: dict[str, dict] = {}

    def run_stage(name: str, payload: dict) -> dict:
        resp = client.post(f"/{name}", json=payload)
        assert resp.status_code == 200, resp.text
        job = resp.json()["job_id"]
        result, event = None, None
        with client.stream("GET", f"/jobs/{job}/stream") as stream:
            assert stream.status_code == 200, stream.status_code
            for line in stream.iter_lines():
                if line.startswith("event:"):
                    event = line.split(":", 1)[1].strip()
                elif line.startswith("data:"):
                    payload_json = json.loads(line[5:])
                    if event == "error":
                        raise AssertionError(f"stage {name} errored: {payload_json}")
                    if event == "result":
                        result = payload_json
        assert result is not None, f"{name} stream ended without a result"
        return result

    @check("/health")
    def _():
        r = client.get("/health")
        assert r.status_code == 200, r.text
        return r.json().get("status", "ok")

    @check("beat 1 — analyze streams a health report")
    def _():
        from schemas import StoryHealthReport

        stages["analysis"] = run_stage("analyze", {"text": HERO_TEXT})
        report = StoryHealthReport(**stages["analysis"])
        return f"{len(report.beats)} beats · cliffhanger {report.cliffhanger.band} · arc {report.arc_name}"

    @check("beat 2 — direct casts and scripts the scene")
    def _():
        from schemas import PerformanceScript

        stages["script"] = run_stage("direct", {"text": HERO_TEXT})
        script = PerformanceScript(**stages["script"])
        return f"{len(script.characters)} cast · {len(script.lines)} lines"

    @check("beat 3 — QC holds the render and flags a line")
    def _():
        from schemas import QCReport

        stages["qc"] = run_stage("qc", {"text": HERO_TEXT})
        qc = QCReport(**stages["qc"])
        assert qc.summary.verdict == "hold", "the demo needs a flaw to catch — verdict was publish"
        assert qc.summary.flagged_line_ids, "no flagged line to reveal"
        assert qc.ab_demo, "A/B clips missing — the comprehension beat needs them"
        return f"{qc.summary.verdict} · flagged {qc.summary.flagged_line_ids} · {qc.lufs} LUFS"

    @check("beat 3 — the Producer returns a reasoned release decision")
    def _():
        verdict = stages["qc"].get("producer")
        assert verdict, "no producer verdict on the report"
        assert verdict["reasoning"].strip(), "a decision without reasoning is just a threshold"
        assert verdict["basis"] in {"model", "policy"}
        return (
            f"{verdict['decision']} · {verdict['confidence']} confidence · {verdict['basis']}"
            + (" · overruled the rule" if verdict["overruled_rule"] else "")
        )

    @check("the overrule scene is armed (same defect, lower stakes → publish)")
    def _():
        second = run_stage("qc", {"text": OVERRULE_TEXT})
        assert second["summary"]["verdict"] == "hold", "the rule must still say hold, or there is nothing to overrule"
        verdict = second["producer"]
        assert verdict["overruled_rule"] is True, (
            "this scene exists to show the Producer departing from the rule — it upheld it instead"
        )
        assert verdict["decision"] == "publish", verdict["decision"]
        hero = stages["qc"]["producer"]["decision"]
        assert hero != verdict["decision"], (
            "both cached scenes resolved the same way — the contrast the demo rests on is gone"
        )
        return f"hero {hero} vs overrule scene {verdict['decision']}"

    @check("the Producer reasons over measurements, never audio")
    def _():
        import producer

        assert "not heard the audio" in producer.PRODUCER_INSTRUCTIONS
        evidence = producer._evidence(stages["qc"], stages["analysis"])
        assert "render" not in evidence and "timeline" not in evidence
        return f"{len(evidence['flagged_lines'])} flagged line(s) judged on stakes"

    @check("beat 3 — regenerate flips the verdict to publish")
    def _():
        line_id = stages["qc"]["summary"]["flagged_line_ids"][0]
        r = client.post("/regenerate", json={"text": HERO_TEXT, "line_id": line_id})
        assert r.status_code == 200, r.text
        flipped = r.json()
        assert flipped["summary"]["verdict"] == "publish", flipped["summary"]
        return f"{line_id} → publish · render {flipped.get('render')}"

    @check("publish → share page payload → cover → export")
    def _():
        short_id = client.post("/publish", json={"text": HERO_TEXT}).json()["short_id"]
        scene = client.get(f"/shares/{short_id}")
        cover = client.get(f"/shares/{short_id}/cover.svg")
        export = client.get(f"/export/{short_id}")
        assert scene.status_code == 200 and cover.status_code == 200 and export.status_code == 200, (
            scene.status_code, cover.status_code, export.status_code
        )
        return f"/scene/{short_id} · cover {len(cover.content)}B · export {len(export.content) // 1024}KB"

    @check("audio seeking works (HTTP 206 range)")
    def _():
        name = stages["qc"]["render"]
        r = client.get(f"/renders/{name}", headers={"Range": "bytes=0-2047"})
        assert r.status_code == 206, f"expected 206, got {r.status_code}"
        return f"{r.headers.get('content-range')}"

    section("Honesty guardrails")

    @check("the flat line is acoustically flat (no hardcoded detector)")
    def _():
        import prosody

        ab = stages["qc"]["ab_demo"]
        flat = prosody.features((RENDERS_DIR / ab["flat_render"]).read_bytes())
        directed = prosody.features((RENDERS_DIR / ab["directed_render"]).read_bytes())
        assert prosody.measured_band(flat) == "low", flat
        assert prosody.measured_band(directed) == "high", directed
        return f"arousal {flat['arousal']} (flat) vs {directed['arousal']} (directed)"

    @check("cached reports claim no measurement they didn't take")
    def _():
        lines = 0
        for entry in manifest["entries"].values():
            for c in (entry.get("qc") or {}).get("line_checks") or []:
                lines += 1
                for field in ("ser_basis", "audiollm_basis", "arousal"):
                    assert c.get(field) is None, (
                        f"cached line {c['line_id']} asserts {field}={c[field]!r} — a fixture must "
                        "not claim a measurement no model took"
                    )
        for name, entry in manifest["entries"].items():
            qc = entry.get("qc") or {}
            assert qc.get("lufs") is None, (
                f"cached scene {name} asserts a loudness figure — loudness is measured off the "
                "render at request time, never carried in the fixture"
            )
            assert not qc.get("voice_distinctiveness"), (
                f"cached scene {name} asserts voice pairs — separation is measured off the render "
                "at request time, and an embedding cosine is never fabricated"
            )
        return f"no basis or arousal asserted across {lines} cached lines"

    @check("the landing panel is generated from the fixture, not copied from it")
    def _():
        """It used to hand-copy the hero's lines and timings, and shipped numbers the manifest had stopped
        asserting. It is generated now, so this checks the generated file still matches the fixture.
        """
        panel = ROOT.parent / "web" / "components" / "ListenBackPanel.tsx"
        generated = ROOT.parent / "web" / "content" / "heroPanel.generated.ts"
        if not panel.exists():
            return "skipped: panel not found"
        src = panel.read_text()
        assert "lufs" not in src.lower(), "the panel states a loudness it cannot measure"
        assert "wpm:" not in src, "the panel authors a pace instead of deriving it from the timeline"
        assert "heroPanel" in src, "the panel must read the generated fixture data"
        assert generated.exists(), "run api/scripts/gen_hero_panel.py"

        sys.path.insert(0, str(ROOT / "scripts"))
        import gen_hero_panel

        expected = gen_hero_panel.panel_data()
        body = generated.read_text()
        for line in expected["lines"]:
            assert line["text"] in body, f"generated panel is stale: missing {line['id']}"
            assert f'"startS": {line["startS"]}' in body, f"generated panel has drifted on {line['id']}"
        return f"{len(expected['lines'])} lines generated from the hero fixture"

    @check("reported pace is the timeline's own, and out of band means flagged")
    def _():
        """Two different claims. The stand-in scenes are built to sit in band, because the demo turns on one
        planted flaw and nothing else. A captured scene is real speech and its pace genuinely varies, so what
        must hold there is that QC caught it rather than that it never happened.
        """
        import qc_live
        from cache import key
        from scenes import SCENES

        stand_ins = {key(sc["text"]) for sc in SCENES if not sc.get("capture", True)}
        seen, caught = [], 0
        for k, entry in manifest["entries"].items():
            qc = entry.get("qc") or {}
            paced = {f["line_id"] for f in qc.get("flags") or [] if f["type"] == "pacing"}
            for t in qc.get("timeline") or []:
                dur = max(0.01, t["end_s"] - t["start_s"])
                wpm = round(len(t["text"].split()) / dur * 60, 1)
                in_band = qc_live.WPM_LOW <= wpm <= qc_live.WPM_HIGH
                if k in stand_ins:
                    assert in_band, (
                        f"{qc.get('render')} {t['line_id']} speaks at {wpm} wpm, outside the "
                        f"{qc_live.WPM_LOW} to {qc_live.WPM_HIGH} band, so QC would flag it for pacing"
                    )
                elif not in_band:
                    assert t["line_id"] in paced, (
                        f"{qc.get('render')} {t['line_id']} speaks at {wpm} wpm and carries no pacing flag, "
                        "so the report hides a defect the timeline states"
                    )
                    caught += 1
                seen.append(wpm)
        return f"{len(seen)} cached lines, {min(seen)} to {max(seen)} wpm, {caught} out of band and flagged"

    @check("reported loudness matches the file it describes")
    def _():
        import audiomix
        import pipeline

        if not audiomix.available():
            return "skipped: no ffmpeg to measure with"
        seen = []
        for entry in manifest["entries"].values():
            render = (entry.get("qc") or {}).get("render")
            if not render:
                continue
            reported = asyncio.run(pipeline._cached_lufs(render))
            measured = asyncio.run(audiomix.measure_lufs(str(RENDERS_DIR / render)))
            assert reported == measured, f"reported {reported} but {render} measures {measured}"
            seen.append(f"{render} {measured}")
        return " · ".join(seen)

    @check("dual-path rule is flag-only-when-both-disagree")
    def _():
        import ser

        assert ser.reconcile("angry", "neutral", "angry")["should_flag"] is False
        assert ser.reconcile("angry", "neutral", "neutral")["should_flag"] is True
        return "locked rule holds"

    @check("no banned claim asserted in shipped copy")
    def _():
        banned = ["predict churn", "predicts churn", "drop-off prediction", "make people pay",
                  "listeners will pay", "95% accurate", "95 % accurate"]
        negations = ("not ", "never", "n't", "no ", "without", "banned", "instead of", "rather than", "unless")
        hits = []
        docs = ["README.md", "ARCHITECTURE.md"]
        for path in [ROOT.parent / "web" / "content" / "copy.ts", *(ROOT.parent / d for d in docs)]:
            if not path.exists():
                continue
            in_banned_list = False
            for lineno, line in enumerate(path.read_text().splitlines(), 1):
                if "bannedclaims" in line.lower():
                    in_banned_list = True
                elif in_banned_list and "] as const" in line:
                    in_banned_list = False
                    continue
                if in_banned_list:
                    continue
                low = line.lower().replace("*", "").replace("_", "").replace("`", "")
                if any(b in low for b in banned) and not any(n in low for n in negations):
                    hits.append(f"{path.name}:{lineno}")
        assert not hits, f"unqualified banned claim at {hits}"
        return f"{len(banned)} phrases checked across copy.ts + {' + '.join(docs)}"

    @check("no em or en dash in a user-visible surface")
    def _():
        surfaces = [
            ROOT.parent / "web" / "content" / "copy.ts",
            ROOT.parent / "README.md",
            ROOT.parent / "ARCHITECTURE.md",
            ROOT / "cache" / "manifest.json",
        ]
        surfaces += sorted((ROOT.parent / "web" / "app").rglob("*.tsx"))
        hits = []
        for path in surfaces:
            if not path.exists():
                continue
            for lineno, line in enumerate(path.read_text().splitlines(), 1):
                if "—" in line or "–" in line:
                    hits.append(f"{path.name}:{lineno}")
        assert not hits, f"em or en dash at {hits[:8]}"
        return f"{len(surfaces)} shipped surfaces clean"

    section("Evals (reported as agreement, never as quality)")

    @check("eval bench matches the published numbers")
    def _():
        import eval as evals

        report = evals.run_eval()
        emotion, arc = report["emotion"], report["arc"]
        assert (emotion["n"], emotion["accuracy"], emotion["cohen_kappa"]) == (30, 0.867, 0.843), emotion
        assert (arc["n"], arc["accuracy"], arc["cohen_kappa"]) == (14, 0.857, 0.829), arc
        return (
            f"emotion {emotion['accuracy']} acc / κ {emotion['cohen_kappa']} (n={emotion['n']}) · "
            f"arc {arc['accuracy']} acc / κ {arc['cohen_kappa']} (n={arc['n']})"
        )

    stack.close()

    section("Data layer + flywheel")
    from config import get_settings
    from db import get_db

    settings = get_settings()
    loop = asyncio.new_event_loop()

    @check("operational store reachable")
    def _():
        events = loop.run_until_complete(get_db().fetch_qc_events())
        return f"{settings.db_backend} · {len(events)} qc_events"

    @check("parquet export writes (lakehouse sink)")
    def _():
        import metrics

        out = loop.run_until_complete(metrics.export_parquet())
        return f"{out['rows']} rows → {Path(out['path']).name}"

    section("Live seams (optional — cached demo needs none)")
    seams = [
        ("OPENAI_API_KEY (director + rewrite + audio-LLM)", lambda: bool(settings.openai_api_key)),
        ("ELEVENLABS_API_KEY (Eleven v3 render)", lambda: bool(settings.elevenlabs_api_key)),
        ("transcript diff (uv sync --extra asr)", lambda: __import__("asr").available()),
        ("acoustic SER model (uv sync --extra ser)", lambda: __import__("ser").available()),
        ("offline render (uv sync --extra local)", lambda: __import__("tts_local").available()),
        ("prosody arousal proxy (no weights needed)", lambda: True),
        ("R2 blob offload", lambda: __import__("storage").available()),
        ("MongoDB Atlas selected", lambda: settings.db_backend == "mongo"),
        ("Clerk JWKS auth (else dev-login)", lambda: bool(settings.clerk_jwt_issuer)),
    ]
    for label, probe in seams:
        @check(label, critical=args.strict)
        def _(probe=probe):
            assert probe(), "not configured"
            return "ready"

    section("Run mode")

    @check("exactly two modes exist, demo and live", critical=True)
    def _():
        import schemas

        labels = set(schemas.RewriteResult.model_fields["source"].annotation.__args__[0].__args__)
        assert labels == {"demo", "live"}, f"a third mode leaked into the source label: {labels}"
        get_settings().mode = "live"
        assert config.mode() == ("live" if settings.openai_api_key else "demo")
        get_settings().mode = "demo"
        assert config.mode() == "demo"
        return f"configured: {configured_mode}"

    loop.run_until_complete(get_db().close())
    loop.close()

    critical_failures = [label for label, ok, critical in results if critical and not ok]
    optional_gaps = [label for label, ok, critical in results if not critical and not ok]

    print()
    if critical_failures:
        print(f"{RED}{BOLD}NOT DEMO READY{RESET} — {len(critical_failures)} critical failure(s):")
        for label in critical_failures:
            print(f"  {RED}✗{RESET} {label}")
        return 1
    print(f"{GREEN}{BOLD}DEMO READY{RESET} — sacred path green, {len(optional_gaps)} optional seam(s) unconfigured.")
    if optional_gaps:
        print(f"{DIM}  offline-only: {', '.join(optional_gaps)}{RESET}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
