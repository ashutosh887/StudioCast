"""Rebuild the gitignored demo renders from the deterministic recipe.

    python3 api/scripts/gen_renders.py [--out DIR] [--verify]

Every file the manifest refers to is built from the manifest itself, so a captured scene needs no edit
here. Timings match the timeline, so every start_s/end_s stays literally true, and the flagged line is
rendered genuinely flat; nothing hardcodes which line gets flagged. `--verify` checks what this run
wrote, never a captured render it deliberately kept.

This writes stand-ins. An existing file is kept unless --force, so it cannot overwrite a real capture.
"""

from __future__ import annotations

import argparse
import hashlib
import math
import shutil
import subprocess
import sys
import tempfile
import wave
from array import array
from pathlib import Path

SR = 16000
FADE_S = 0.12
PEAK = 0.32
LINE_FADE_S = 0.012
FIT_MARGIN = 1.08
RATE_MAX = 260
SILENCE_FLOOR = 150
TAIL_S = 0.04
SFX_PEAK = 0.11
FLAT_PEAK = 0.11
FLAT_RATE = 140
LEVEL_WIN_S = 0.02
LEVEL_FLOOR = 3.0

RENDERS_DIR = Path(__file__).resolve().parent.parent / "cache" / "renders"

SPEECH = sys.platform == "darwin" and shutil.which("say") is not None

HELEN = "Karen"
HOLMES = "Daniel"
WATSON = "Reed (English (UK))"
MERRYWEATHER = "Rocko (English (UK))"


def _bare(text: str) -> str:
    """Punctuation stripped, so `say` does not put a question mark's rise back into the flat take."""
    return "".join(c for c in text if c.isalnum() or c.isspace())


def _level(pcm: array) -> array:
    """Level the frame energy so the line keeps its voice and loses its dynamic contour.

    This is what the arousal proxy reads: 40% of the score is p90-p10 loudness range. The earlier
    version chased pitch instead, one `say` call per word under `[[pbas]]`, and that produced the
    chopped growl the demo shipped with. Embedded speech commands are ignored by this `say`, so the
    pitch never moved and only the chopping was audible.
    """
    win = max(1, int(LEVEL_WIN_S * SR))
    env = [
        math.sqrt(sum(v * v for v in pcm[i : i + win]) / max(1, len(pcm[i : i + win])))
        for i in range(0, len(pcm), win)
    ]
    voiced = sorted(e for e in env if e > LEVEL_FLOOR)
    if not voiced:
        return pcm
    target = voiced[len(voiced) // 2]
    out = array("h")
    for i, v in enumerate(pcm):
        a = i // win
        b = min(a + 1, len(env) - 1)
        frac = (i % win) / win
        e = env[a] * (1 - frac) + env[b] * frac
        gain = 1.0 if e <= LEVEL_FLOOR else max(0.2, min(6.0, target / e))
        out.append(int(max(-32768, min(32767, round(v * gain)))))
    return out



_SPOKEN: dict[tuple, list[float]] = {}


def _say(voice: str, text: str, rate: int) -> array:
    with tempfile.TemporaryDirectory() as tmp:
        src, dst = Path(tmp) / "line.txt", Path(tmp) / "line.wav"
        src.write_text(text, encoding="utf-8")
        subprocess.run(
            [
                "say", "-v", voice, "-r", str(rate),
                "--file-format=WAVE", f"--data-format=LEI16@{SR}", "--channels=1",
                "-o", str(dst), "-f", str(src),
            ],
            check=True,
            capture_output=True,
        )
        with wave.open(str(dst), "rb") as w:
            pcm = array("h")
            pcm.frombytes(w.readframes(w.getnframes()))
    return pcm


def _trimmed(voice: str, text: str, rate: int) -> array:
    pcm = _say(voice, text, rate)
    last = next((i for i in range(len(pcm) - 1, -1, -1) if abs(pcm[i]) > SILENCE_FLOOR), len(pcm) - 1)
    return pcm[: min(len(pcm), last + int(TAIL_S * SR))]


def _spoken(cue: tuple) -> list[float]:
    dur, voice, rate, peak, text, flat = cue
    key = (voice, text, rate, dur, peak, flat)
    if key in _SPOKEN:
        return _SPOKEN[key]
    limit = int(round(dur * SR))
    pcm = _trimmed(voice, text, rate)
    for _ in range(2):
        if len(pcm) <= limit:
            break
        rate = min(RATE_MAX, int(rate * FIT_MARGIN * len(pcm) / limit))
        pcm = _trimmed(voice, text, rate)
    pcm = pcm[:limit]
    if flat:
        pcm = _level(pcm)
    scale = peak / (max((abs(v) for v in pcm), default=1) or 1)
    fade = max(1, int(LINE_FADE_S * SR))
    out = [v * scale * min(1.0, (i + 1) / fade, (len(pcm) - i) / fade) for i, v in enumerate(pcm)]
    _SPOKEN[key] = out
    return out


def _place(buf: list[float], t0: float, cue: tuple) -> None:
    off = int(round(t0 * SR))
    for i, v in enumerate(_spoken(cue)):
        if off + i >= len(buf):
            break
        buf[off + i] += v


def _harmonic_sample(freq: float, t: float, harmonics: int) -> float:
    num = sum((1.0 / k) * math.sin(2 * math.pi * freq * k * t) for k in range(1, harmonics + 1))
    return num / sum(1.0 / k for k in range(1, harmonics + 1))


def _segment(
    buf: list[float],
    t0: float,
    t1: float,
    base: float,
    *,
    target: float | None = None,
    vibrato: bool = True,
    syllable_hz: float | None = 3.1,
    harmonics: int = 3,
    amp: float = 1.0,
    swell: bool = False,
) -> None:
    n0, n1 = int(round(t0 * SR)), int(round(t1 * SR))
    dur = (n1 - n0) / SR
    if dur <= 0:
        return
    fpad = max(1, int(FADE_S * SR))
    for i in range(n0, min(n1, len(buf))):
        t = (i - n0) / SR
        frac = t / dur
        freq = base if target is None else base + (target - base) * frac**1.5
        if vibrato:
            freq *= 1.0 + 0.03 * math.sin(2 * math.pi * 5.5 * t)
        s = _harmonic_sample(freq, t, harmonics)
        if syllable_hz:
            s *= 0.6 + 0.4 * (0.5 + 0.5 * math.sin(2 * math.pi * syllable_hz * t))
        env = 1.0
        head, tail = i - n0, n1 - i
        if head < fpad:
            env *= head / fpad
        if tail < fpad:
            env *= tail / fpad
        if swell:
            env *= 0.7 + 0.3 * frac
        buf[i] += amp * s * env


def _whistle(buf: list[float], t0: float, t1: float, f0: float = 620, f1: float = 1050, amp: float = 0.5) -> None:
    n0, n1 = int(round(t0 * SR)), int(round(t1 * SR))
    dur = (n1 - n0) / SR
    if dur <= 0:
        return
    fpad = max(1, int(FADE_S * SR))
    for i in range(n0, min(n1, len(buf))):
        t = (i - n0) / SR
        freq = f0 + (f1 - f0) * (t / dur)
        s = 0.7 * math.sin(2 * math.pi * freq * t) + 0.3 * math.sin(2 * math.pi * freq * 2 * t)
        env = 1.0
        head, tail = i - n0, n1 - i
        if head < fpad:
            env *= head / fpad
        if tail < fpad:
            env *= tail / fpad
        buf[i] += amp * s * env


def _write(path: Path, buf: list[float], normalize: bool) -> None:
    if normalize:
        peak = max((abs(x) for x in buf), default=1.0) or 1.0
        scale = PEAK / peak * 32767.0
    else:
        scale = 32767.0
    pcm = array("h", (int(max(-32768, min(32767, round(x * scale)))) for x in buf))
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())



VOICE_POOL = ["Karen", "Daniel", "Reed (English (UK))", "Rocko (English (UK))", "Moira", "Tom"]
BASE_FREQ = [196.0, 130.8, 146.8, 110.0, 220.0, 98.0]


def _load_manifest() -> dict:
    import json

    return json.loads((RENDERS_DIR.parent / "manifest.json").read_text())


def _key(text: str) -> str:
    """Mirrors `cache.key`. Inlined on purpose: CI runs this script on a bare interpreter, so importing
    the app would pull pydantic in and fail before a single render was built.
    """
    return hashlib.sha256(" ".join(text.split()).lower().encode()).hexdigest()


def _stand_in_entries() -> list[dict]:
    """Only the scenes this script is the renderer for. A captured scene's audio came from a real model
    and cannot be reproduced here, so it is never a candidate, with or without --force.
    """
    sys.path.insert(0, str(RENDERS_DIR.parents[1]))
    from scenes import SCENES

    wanted = {_key(s["text"]) for s in SCENES if not s.get("capture", True)}
    return [e for k, e in _load_manifest()["entries"].items() if k in wanted]


def _cast(entry: dict) -> dict[str, int]:
    """A stable voice slot per character, so a rebuild casts the stand-in the same way every time."""
    names = sorted({t["character"] for t in entry["qc"]["timeline"] if t.get("character")})
    return {name: i % len(VOICE_POOL) for i, name in enumerate(names)}


def _flagged_line(entry: dict) -> str | None:
    ab = (entry["qc"] or {}).get("ab_demo") or {}
    if ab.get("line_id"):
        return ab["line_id"]
    emotion = [f["line_id"] for f in entry["qc"].get("flags") or [] if f.get("type") == "emotion"]
    return emotion[0] if emotion else None


def _scene(entry: dict, *, directed: bool) -> list[float]:
    """Paste each line into its own manifest slot. The flagged line is genuinely monotone unless directed."""
    buf = [0.0] * int(round(entry["duration_s"] * SR))
    slots = _cast(entry)
    flagged = _flagged_line(entry)
    for tl in entry["qc"]["timeline"]:
        slot = slots.get(tl.get("character") or "", 0)
        dur = max(0.2, tl["end_s"] - tl["start_s"])
        flat = tl["line_id"] == flagged and not directed
        if SPEECH:
            voice = VOICE_POOL[slot]
            text = _bare(tl["text"]) if flat else tl["text"]
            rate, peak = (FLAT_RATE, FLAT_PEAK) if flat else (150, 0.30)
            _place(buf, tl["start_s"], (dur, voice, rate, peak, text, flat))
        else:
            base = BASE_FREQ[slot]
            _segment(buf, tl["start_s"], tl["end_s"], base,
                     target=None if flat else base * 1.4, vibrato=not flat,
                     amp=0.5 if flat else 1.0)
    return buf


def _slice(buf: list[float], t0: float, t1: float) -> list[float]:
    return buf[int(round(t0 * SR)):int(round(t1 * SR))]


def _plan() -> dict[str, tuple[list[float], int]]:
    """Every file the manifest refers to, with the frame count the manifest implies."""
    out: dict[str, tuple[list[float], int]] = {}
    for entry in _stand_in_entries():
        flawed, fixed = _scene(entry, directed=False), _scene(entry, directed=True)
        out[entry["render"]] = (flawed, len(flawed))
        if entry.get("render_fixed"):
            out[entry["render_fixed"]] = (fixed, len(fixed))
        ab = (entry["qc"] or {}).get("ab_demo") or {}
        timing = next((t for t in entry["qc"]["timeline"] if t["line_id"] == ab.get("line_id")), None)
        if ab and timing:
            flat_clip = _slice(flawed, timing["start_s"], timing["end_s"])
            directed_clip = _slice(fixed, timing["start_s"], timing["end_s"])
            out[ab["flat_render"]] = (flat_clip, len(flat_clip))
            out[ab["directed_render"]] = (directed_clip, len(directed_clip))
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description="Regenerate StudioCast demo render assets")
    ap.add_argument("--out", type=Path, default=RENDERS_DIR, help="output directory")
    ap.add_argument("--verify", action="store_true", help="re-open each file and assert format/duration")
    ap.add_argument("--force", action="store_true",
                    help="overwrite renders that already exist; without it, captured audio is left alone")
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    print(f"dialogue source: {'macOS say (local offline stand-in)' if SPEECH else 'synthetic tone beds'}")
    plan = _plan()
    written: dict[str, int] = {}
    for name, (buf, frames) in plan.items():
        target = args.out / name
        if target.exists() and not args.force:
            print(f"kept {target} (already rendered; --force to replace)")
            continue
        _write(target, buf, normalize=not SPEECH)
        written[name] = frames
        print(f"wrote {target}")
    if args.verify:
        for name, frames in written.items():
            with wave.open(str(args.out / name), "rb") as w:
                assert w.getnchannels() == 1 and w.getframerate() == SR and w.getsampwidth() == 2, name
                assert w.getnframes() == frames, (name, w.getnframes(), frames)
            print(f"verified {name}: 1ch/16kHz/16bit, {frames} frames")
        print("OK")


if __name__ == "__main__":
    main()
