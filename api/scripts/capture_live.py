"""Freeze a real live run into the demo cache. Every cached value is captured pipeline output, never authored.

One line is rendered with expression suppressed, so the audio really is delivered flat while the script
still asks for the emotion. That is a nudge, not a guarantee: the A/B follows whichever line QC actually
flagged, so the comparison is always a real failure rather than one asserted in advance.
"""

import argparse
import asyncio
import copy
import json
import os
import shutil
import sys
from pathlib import Path

os.environ["MODE"] = "live"
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pipeline  # noqa: E402
import qc_live  # noqa: E402
from cache import MANIFEST, RENDERS_DIR, key  # noqa: E402
from jobs import store  # noqa: E402
from scenes import SCENES  # noqa: E402

UNMEASURED = ("ser_basis", "audiollm_basis", "arousal")


def _strip(report: dict) -> dict:
    """A fixture may not carry a reading taken on another machine. Loudness and separation are measured off
    the file at request time, and the rungs belong to that measurement, not to this one.
    """
    out = copy.deepcopy(report)
    out["lufs"] = None
    out["voice_distinctiveness"] = []
    for check in out.get("line_checks") or []:
        for field in UNMEASURED:
            check[field] = None
    return out


async def _stage(name: str, coro_factory):
    job = store.create(name)
    await coro_factory(job)
    if job.status != "done" or job.result is None:
        raise SystemExit(f"{name} failed: {job.error}")
    return job, job.result


def _pick_flaw(script: dict) -> str:
    """The most strongly directed line, so a flat delivery of it is the most audible failure. Later beats are
    preferred, because the demo turns on the flaw landing on a line that carries the scene.
    """
    loud = {"anger", "fear", "surprise"}
    candidates = [l["id"] for l in script["lines"] if l["emotion"] in loud and (l.get("audio_tags") or [])]
    return candidates[-1] if candidates else script["lines"][-1]["id"]


def _adopt(src_name: str, dest_name: str) -> str:
    src, dest = RENDERS_DIR / src_name, RENDERS_DIR / dest_name
    if src.resolve() != dest.resolve():
        shutil.copyfile(src, dest)
    return dest_name


async def capture(slug: str, title: str, text: str) -> tuple[str, dict]:
    print(f"\n=== {slug} ===", flush=True)

    _, analysis = await _stage("analyze", lambda j: pipeline.analyze_run(j, text))
    print(f"  analysis: {len(analysis['beats'])} beats, hook {analysis['hook_score_0_100']}", flush=True)

    script_job, script = await _stage("direct", lambda j: pipeline.direct_run(j, text, slug))
    print(f"  script: {len(script['characters'])} voices, {len(script['lines'])} lines", flush=True)

    flaw_id = _pick_flaw(script)
    engine = qc_live.renderer()
    script["characters"] = engine.resolve_cast(script["characters"], await engine.catalogue())
    print(f"  renderer: {engine.__name__}, cast {[(c['name'], c['voice_id']) for c in script['characters']]}", flush=True)

    meta = await qc_live.render_scene(script, f"{slug}-flawed", flat={flaw_id})
    if not meta:
        raise SystemExit(f"{slug}: the flawed render produced no audio")
    report = await qc_live.live_qc(script, meta)
    render = _adopt(report["render"], f"{slug}.wav")
    print(f"  flawed render: {render} {report['duration_s']}s, flags={[f['line_id'] for f in report['flags']]}", flush=True)

    fixed_meta = await qc_live.render_scene(script, f"{slug}-fixed", takes={flaw_id: 1})
    if not fixed_meta:
        raise SystemExit(f"{slug}: the corrected render produced no audio")
    fixed_report = await qc_live.live_qc(script, fixed_meta)
    render_fixed = _adopt(fixed_report["render"], f"{slug}-fixed.wav")
    print(f"  fixed render: {render_fixed}, flags={[f['line_id'] for f in fixed_report['flags']]}", flush=True)

    caught = [f["line_id"] for f in report["flags"] if f["type"] == "emotion"]
    ab_id = flaw_id if flaw_id in caught else (caught[0] if caught else None)
    if ab_id != flaw_id:
        print(f"  the flat take on {flaw_id} was not caught; A/B follows the flag QC did raise: {ab_id}", flush=True)
    timing = next((t for t in report["timeline"] if t["line_id"] == ab_id), None) if ab_id else None
    ab = None
    if timing:
        flat_clip = _clip(render, timing, f"{slug}-{ab_id}-flat.wav")
        directed_clip = _clip(render_fixed, timing, f"{slug}-{ab_id}-directed.wav")
        ab = {
            "line_id": ab_id,
            "directed_emotion": next(c["directed_emotion"] for c in report["line_checks"] if c["line_id"] == ab_id),
            "flat_render": flat_clip,
            "directed_render": directed_clip,
        }

    verdict = await pipeline.producer.decide(report, analysis)
    rewrite = await pipeline.rewrite_run(text)

    qc = _strip(report)
    qc["render"] = render
    qc["ab_demo"] = ab
    qc["producer"] = verdict.model_dump()
    for item in qc.get("timeline") or []:
        item.setdefault("character", "")

    store.get(script_job.id)
    entry = {
        "title": title,
        "text": text,
        "analysis": analysis,
        "script": script,
        "qc": qc,
        "render": render,
        "render_fixed": render_fixed,
        "cover": f"/shares/{key(text)[:16]}/cover.svg",
        "duration_s": report["duration_s"],
        "rewrite": rewrite,
    }
    print(f"  producer: {verdict.decision} ({verdict.basis})", flush=True)
    return key(text), entry


def _clip(render_name: str, timing: dict, out_name: str) -> str:
    import wave

    src = RENDERS_DIR / render_name
    with wave.open(str(src)) as w:
        rate, n = w.getframerate(), w.getnframes()
        w.setpos(min(int(timing["start_s"] * rate), n))
        frames = w.readframes(max(0, min(int((timing["end_s"] - timing["start_s"]) * rate), n)))
        params = w.getparams()
    with wave.open(str(RENDERS_DIR / out_name), "wb") as out:
        out.setparams(params)
        out.writeframes(frames)
    return out_name


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*", help="capture just these slugs")
    args = ap.parse_args()

    picked = [s for s in SCENES if not args.only or s["slug"] in args.only]
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {"version": 1, "entries": {}}
    if not args.only:
        manifest["entries"] = {}

    done = 0
    for scene in picked:
        try:
            k, entry = await capture(scene["slug"], scene["title"], scene["text"])
        except Exception as exc:
            print(f"  {scene['slug']} FAILED: {exc}", flush=True)
            print(f"\nstopped after {done} scene(s); rerun to resume", flush=True)
            break
        manifest["entries"][k] = entry
        MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")
        done += 1
        print(f"  committed to manifest ({done}/{len(picked)})", flush=True)

    print(f"\n{done} of {len(picked)} scenes captured into {MANIFEST}")
    if done:
        import gen_hero_panel

        gen_hero_panel.main()


if __name__ == "__main__":
    asyncio.run(main())
