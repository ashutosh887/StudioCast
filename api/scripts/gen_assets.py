"""Build the music-bed and SFX bank the Director's cues are mixed from.

The bank is generated rather than downloaded, so a fresh clone has one with no network and no
licence question: these are our own deterministic synth tones, not sampled recordings. That makes
`audiomix.mix` actually duck a bed under dialogue instead of returning the dialogue untouched, which
is what it did for as long as `ASSETS_DIR` pointed at nothing.

    python3 api/scripts/gen_assets.py --verify

Names must match the keys in `music.BEDS` and `sfxmatch.BANK` exactly, because those are what the
lexical matcher returns and what the mixer then looks for on disk.
"""

from __future__ import annotations

import argparse
import math
import wave
from array import array
from pathlib import Path

SR = 16000
BED_S = 20.0
BED_PEAK = 0.18
SFX_PEAK = 0.5
FADE_S = 0.6

ASSETS_DIR = Path(__file__).resolve().parent.parent / "assets"


def _noise(i: int) -> float:
    """Deterministic pseudo-noise in [-1, 1]. No RNG, so every rebuild is identical."""
    return (math.sin(i * 12.9898) * 43758.5453) % 2.0 - 1.0


def _write(path: Path, samples: list[float], peak: float) -> None:
    top = max((abs(s) for s in samples), default=1.0) or 1.0
    scale = peak / top * 32767.0
    pcm = array("h", (int(max(-32768, min(32767, round(s * scale)))) for s in samples))
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def _lowpass(xs: list[float], taps: int) -> list[float]:
    """Two running-mean passes. Turns the deterministic hiss into the air a room has under it."""
    for _ in range(2):
        acc, res = 0.0, [0.0] * len(xs)
        for i, v in enumerate(xs):
            acc += v
            if i >= taps:
                acc -= xs[i - taps]
            res[i] = acc / min(i + 1, taps)
        xs = res
    return xs


def _bed(roots: list[float], air_taps: int, air: float, pulse_hz: float | None = None) -> list[float]:
    """Low partials over filtered air, drifting slowly enough that the drift is not itself audible.

    The earlier beds swept a harmonic stack with an amplitude LFO, and at 0.9 Hz on the action bed
    that is a tremolo you hear as wow-wow-wow rather than as atmosphere. Depth is now shallow and the
    only per-beat movement is an optional pulse on the lowest partial.
    """
    n = int(BED_S * SR)
    fade = int(FADE_S * SR)
    hiss = _lowpass([_noise(i) for i in range(n)], air_taps)
    top = max((abs(v) for v in hiss), default=1.0) or 1.0
    out = []
    for i in range(n):
        t = i / SR
        s = 0.0
        for r_i, root in enumerate(roots):
            detune = 1.0 + 0.0012 * math.sin(2 * math.pi * (0.04 + 0.017 * r_i) * t)
            voice = math.sin(2 * math.pi * root * detune * t) + 0.28 * math.sin(4 * math.pi * root * detune * t)
            if pulse_hz and r_i == 0:
                phase = (t * pulse_hz) % 1.0
                voice *= 0.45 + 0.55 * math.exp(-6.0 * phase)
            s += voice / (r_i + 1)
        s /= sum(1.0 / (r + 1) for r in range(len(roots)))
        s = (1.0 - air) * s + air * hiss[i] / top
        s *= 0.9 + 0.1 * math.sin(2 * math.pi * 0.035 * t)
        env = min(1.0, (i + 1) / fade, (n - i) / fade)
        out.append(s * env)
    return out


def _chirp(dur: float, f0: float, f1: float, harmonics: int, noise: float, decay: float) -> list[float]:
    n = int(dur * SR)
    out = []
    for i in range(n):
        t = i / SR
        frac = t / max(dur, 1e-6)
        freq = f0 + (f1 - f0) * frac
        s = sum((1.0 / k) * math.sin(2 * math.pi * freq * k * t) for k in range(1, harmonics + 1))
        s /= sum(1.0 / k for k in range(1, harmonics + 1))
        s += noise * _noise(i)
        out.append(s * math.exp(-decay * t))
    return out


def _wind(dur: float) -> list[float]:
    """Filtered air whose brightness and level sweep. A decaying 320 Hz tone whined instead of howled."""
    n = int(dur * SR)
    bright = _lowpass([_noise(i) for i in range(n)], 24)
    dark = _lowpass(bright, 90)
    out = []
    for i in range(n):
        t = i / SR
        gust = 0.5 + 0.5 * math.sin(2 * math.pi * 0.35 * t - 1.2)
        out.append((dark[i] * (1.0 - gust) + bright[i] * gust) * (0.35 + 0.65 * gust))
    return out


def _bell(dur: float, root: float) -> list[float]:
    """Inharmonic partials with their own decay rates, which is what makes a bell a bell and not a beep."""
    n = int(dur * SR)
    partials = ((1.0, 1.0, 1.8), (2.76, 0.5, 3.2), (5.4, 0.25, 5.0), (8.9, 0.12, 7.5))
    out = []
    for i in range(n):
        t = i / SR
        s = sum(amp * math.sin(2 * math.pi * root * ratio * t) * math.exp(-decay * t) for ratio, amp, decay in partials)
        strike = min(1.0, t / 0.004)
        out.append(s * strike)
    return out


def _burst(dur: float, decay: float, tone: float, noise: float) -> list[float]:
    n = int(dur * SR)
    out = []
    for i in range(n):
        t = i / SR
        s = noise * _noise(i) + (1 - noise) * math.sin(2 * math.pi * tone * t)
        out.append(s * math.exp(-decay * t))
    return out


def _repeats(count: float, gap_s: float, one: list[float]) -> list[float]:
    step = int(gap_s * SR)
    out = [0.0] * (step * int(count) + len(one))
    for r in range(int(count)):
        off = r * step
        for i, v in enumerate(one):
            out[off + i] += v * (1.0 - 0.12 * r)
    return out


BEDS = {
    "tension_bed.wav": lambda: _bed([55.0, 82.5], 90, 0.34),
    "warmth_bed.wav": lambda: _bed([98.0, 147.0, 196.0], 140, 0.16),
    "action_bed.wav": lambda: _bed([73.4, 110.0, 146.8], 70, 0.22, pulse_hz=1.6),
    "ambient_bed.wav": lambda: _bed([65.4, 130.8], 160, 0.55),
}

SFX = {
    "train_whistle.wav": lambda: _chirp(1.4, 620, 480, 3, 0.06, 1.4),
    "door_slam.wav": lambda: _burst(0.5, 14.0, 70.0, 0.55),
    "footsteps.wav": lambda: _repeats(5, 0.42, _burst(0.16, 26.0, 110.0, 0.6)),
    "thunder.wav": lambda: _burst(2.4, 1.5, 42.0, 0.8),
    "glass_break.wav": lambda: _repeats(4, 0.05, _burst(0.3, 22.0, 2600.0, 0.7)),
    "clock_chime.wav": lambda: _repeats(3, 1.1, _bell(2.2, 523.3)),
    "wind_howl.wav": lambda: _wind(3.4),
    "fire_crackle.wav": lambda: _repeats(9, 0.22, _burst(0.09, 40.0, 900.0, 0.85)),
}


def main() -> None:
    ap = argparse.ArgumentParser(description="Generate the StudioCast bed and SFX bank")
    ap.add_argument("--out", type=Path, default=ASSETS_DIR)
    ap.add_argument("--verify", action="store_true")
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)

    for name, build in BEDS.items():
        _write(args.out / name, build(), BED_PEAK)
    for name, build in SFX.items():
        _write(args.out / name, build(), SFX_PEAK)
    print(f"wrote {len(BEDS)} beds + {len(SFX)} sfx to {args.out}")

    if args.verify:
        import sys

        sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
        import music
        import sfxmatch

        for expected in (*music.BEDS, *sfxmatch.BANK):
            path = args.out / expected
            assert path.exists(), f"{expected} is matched by name but was not generated"
            with wave.open(str(path), "rb") as w:
                assert (w.getnchannels(), w.getframerate(), w.getsampwidth()) == (1, SR, 2), expected
                assert w.getnframes() > 0, expected
        print(f"verified {len(music.BEDS) + len(sfxmatch.BANK)} assets: 1ch/16kHz/16bit")


if __name__ == "__main__":
    main()
