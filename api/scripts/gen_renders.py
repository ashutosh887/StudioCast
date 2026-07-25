"""Regenerate the StudioCast demo render assets from the deterministic recipe.

The four hero `.wav` files under `api/cache/renders/` are gitignored placeholder
tone beds (not real voices — the Eleven v3 renders drop in event-day). They are
deterministic and reproducible: this script IS the recipe, so a fresh clone with
only stdlib `python3` can rebuild the demo audio. Timings match the `timeline`
in `api/cache/manifest.json`.

    python3 api/scripts/gen_renders.py            # write into api/cache/renders/
    python3 api/scripts/gen_renders.py --out /tmp/r --verify

Honest framing (guardrail): l3 in the main render is rendered deliberately FLAT
so its waveform matches the "delivered flat" QC critique; the fixed render and
the directed A/B clip render l3 with a rising "surprise" contour. No hidden
"always flag l3" detector — the flatness is real in the samples.
"""

from __future__ import annotations

import argparse
import math
import wave
from array import array
from pathlib import Path

SR = 16000
FADE_S = 0.12
PEAK = 0.32

RENDERS_DIR = Path(__file__).resolve().parent.parent / "cache" / "renders"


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


def _write(path: Path, buf: list[float]) -> None:
    peak = max((abs(x) for x in buf), default=1.0) or 1.0
    scale = PEAK / peak * 32767.0
    pcm = array("h", (int(max(-32768, min(32767, round(x * scale)))) for x in buf))
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def _main_render(directed_l3: bool) -> list[float]:
    buf = [0.0] * int(11.5 * SR)
    _segment(buf, 0.5, 3.3, 208, syllable_hz=3.1, harmonics=3)
    _whistle(buf, 3.5, 4.4)
    _segment(buf, 4.7, 8.3, 116, syllable_hz=3.1, harmonics=3)
    if directed_l3:
        _segment(buf, 9.0, 10.8, 208, target=338, syllable_hz=3.4, harmonics=4, swell=True)
    else:
        _segment(buf, 9.0, 10.8, 208, vibrato=False, syllable_hz=None, harmonics=3)
    return buf


def _ab_clip(directed: bool) -> list[float]:
    buf = [0.0] * int(1.8 * SR)
    if directed:
        _segment(buf, 0.0, 1.8, 200, target=330, syllable_hz=3.4, harmonics=4, swell=True)
    else:
        _segment(buf, 0.0, 1.8, 208, vibrato=False, syllable_hz=None, harmonics=3)
    return buf


RENDERS = {
    "speckled-band.wav": lambda: _main_render(directed_l3=False),
    "speckled-band-fixed.wav": lambda: _main_render(directed_l3=True),
    "speckled-band-l3-flat.wav": lambda: _ab_clip(directed=False),
    "speckled-band-l3-directed.wav": lambda: _ab_clip(directed=True),
}

EXPECTED_FRAMES = {
    "speckled-band.wav": 184000,
    "speckled-band-fixed.wav": 184000,
    "speckled-band-l3-flat.wav": 28800,
    "speckled-band-l3-directed.wav": 28800,
}


def main() -> None:
    ap = argparse.ArgumentParser(description="Regenerate StudioCast demo render assets")
    ap.add_argument("--out", type=Path, default=RENDERS_DIR, help="output directory")
    ap.add_argument("--verify", action="store_true", help="re-open each file and assert format/duration")
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    for name, build in RENDERS.items():
        _write(args.out / name, build())
        print(f"wrote {args.out / name}")
    if args.verify:
        for name in RENDERS:
            with wave.open(str(args.out / name), "rb") as w:
                assert w.getnchannels() == 1 and w.getframerate() == SR and w.getsampwidth() == 2, name
                assert w.getnframes() == EXPECTED_FRAMES[name], (name, w.getnframes(), EXPECTED_FRAMES[name])
            print(f"verified {name}: 1ch/16kHz/16bit, {EXPECTED_FRAMES[name]} frames")
        print("OK")


if __name__ == "__main__":
    main()
