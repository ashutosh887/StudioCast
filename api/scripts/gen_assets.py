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


def _bed(roots: list[float], lfo_hz: float, harmonics: int, shimmer: float) -> list[float]:
    n = int(BED_S * SR)
    fade = int(FADE_S * SR)
    out = []
    for i in range(n):
        t = i / SR
        s = 0.0
        for r_i, root in enumerate(roots):
            detune = 1.0 + 0.0015 * math.sin(2 * math.pi * (0.07 + 0.03 * r_i) * t)
            for k in range(1, harmonics + 1):
                s += (1.0 / k) * math.sin(2 * math.pi * root * k * detune * t)
        s /= len(roots) * sum(1.0 / k for k in range(1, harmonics + 1))
        s *= 0.75 + 0.25 * math.sin(2 * math.pi * lfo_hz * t)
        s += shimmer * _noise(i) * (0.5 + 0.5 * math.sin(2 * math.pi * 0.11 * t))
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
    "tension_bed.wav": lambda: _bed([55.0, 82.5], 0.09, 4, 0.05),
    "warmth_bed.wav": lambda: _bed([98.0, 147.0, 196.0], 0.13, 3, 0.02),
    "action_bed.wav": lambda: _bed([73.4, 110.0, 146.8], 0.9, 5, 0.04),
    "ambient_bed.wav": lambda: _bed([65.4, 130.8], 0.05, 2, 0.03),
}

SFX = {
    "train_whistle.wav": lambda: _chirp(1.4, 620, 480, 3, 0.06, 1.4),
    "door_slam.wav": lambda: _burst(0.5, 14.0, 70.0, 0.55),
    "footsteps.wav": lambda: _repeats(5, 0.42, _burst(0.16, 26.0, 110.0, 0.6)),
    "thunder.wav": lambda: _burst(2.4, 1.5, 42.0, 0.8),
    "glass_break.wav": lambda: _repeats(4, 0.05, _burst(0.3, 22.0, 2600.0, 0.7)),
    "clock_chime.wav": lambda: _repeats(3, 0.9, _chirp(0.8, 880, 878, 2, 0.0, 3.0)),
    "wind_howl.wav": lambda: _burst(3.0, 0.25, 320.0, 0.9),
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
