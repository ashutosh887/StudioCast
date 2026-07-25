"""Regenerate the StudioCast demo render assets from the deterministic recipe.

The `.wav` files under `api/cache/renders/` are gitignored, so this script IS the
recipe: a fresh clone rebuilds the demo audio with no network and no downloads.
Timings match the `timeline` of the matching entry in `api/cache/manifest.json`.

On macOS the dialogue is spoken by the built-in `say` synthesiser, one `say` call
per line, pasted at the line's manifest offset so every `start_s` / `end_s` /
`duration_s` stays literally true. That is a LOCAL OFFLINE STAND-IN for the Eleven
v3 render, not a TTS model performance: it is here so the cached scenes carry
intelligible words instead of a tone bed. Elsewhere (CI is Linux, no `say`) the
generator falls back to the synthetic tone beds, which keep the same timings.

    python3 api/scripts/gen_renders.py            # write into api/cache/renders/
    python3 api/scripts/gen_renders.py --out /tmp/r --verify

Two cached scenes:
  * `speckled-band*` — the hero. The flagged line (l3) sits on the highest-tension
    beat, so the Producer upholds the rule's hold.
  * `red-headed-league*` — the second scene, where the flagged line (l1) sits on a
    transitional beat, so the Producer overrules the hold and publishes. Same
    defect, different stakes: that contrast is the point, and it is derived from
    the analysed beats, not staged in the fixture.

Honest framing (guardrail): the flagged line of each scene is rendered
deliberately FLAT so the waveform matches the "delivered flat" QC critique. The
flat take is the same voice speaking the same words with the pitch base pinned and
the projection dropped; the directed take (and the fixed render) let the contour
move. Nothing hardcodes "always flag this line": `prosody` measures the
difference, and the numbers are what the guardrail check reads.
"""

from __future__ import annotations

import argparse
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

RENDERS_DIR = Path(__file__).resolve().parent.parent / "cache" / "renders"

SPEECH = sys.platform == "darwin" and shutil.which("say") is not None

HELEN = "Karen"
HOLMES = "Daniel"
WATSON = "Reed (English (UK))"
MERRYWEATHER = "Rocko (English (UK))"


def _monotone(text: str, pbas: int) -> list[str]:
    return [f"[[pbas {pbas}]] {word}" for word in text.split()]


HELEN_L1 = (2.8, HELEN, 128, 0.24, ["[[pbas 40]] [[volm 0.85]] Holmes, [[slnc 140]] I am at my wit's end."])
HOLMES_L2 = (3.6, HOLMES, 148, 0.30, ["[[pbas 44]] You have come in by train this morning, [[slnc 110]] I see."])
HELEN_L3_FLAT = (1.8, HELEN, 140, 0.14, _monotone("You know me then", 50))
HELEN_L3_DIRECTED = (1.8, HELEN, 185, 0.32, ["You know me, then?"])

WATSON_L1_FLAT = (2.6, WATSON, 150, 0.16, ["[[pbas 42]] It is a little off the beaten track is it not"])
WATSON_L1_DIRECTED = (2.6, WATSON, 152, 0.30, ["[[pbas 48]] It is a little off the beaten track, [[slnc 90]] is it not?"])
MERRYWEATHER_L2 = (2.6, MERRYWEATHER, 158, 0.32, ["[[pbas 46]] Down here, gentlemen, [[slnc 100]] and mind the step."])
HOLMES_L3 = (3.2, HOLMES, 138, 0.22, ["[[pbas 36]] [[volm 0.8]] Say nothing, [[slnc 90]] and do not move until I show a light."])
WATSON_L4 = (3.2, WATSON, 144, 0.30, ["[[pbas 40]] The lantern died, [[slnc 110]] and below us [[pbas 54]] a stone shifted."])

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


def _say_chunks(voice: str, chunks: list[str], rate: int) -> array:
    out = array("h")
    for chunk in chunks:
        out.extend(_say(voice, chunk, rate))
    last = next((i for i in range(len(out) - 1, -1, -1) if abs(out[i]) > SILENCE_FLOOR), len(out) - 1)
    return out[: min(len(out), last + int(TAIL_S * SR))]


def _spoken(cue: tuple) -> list[float]:
    dur, voice, rate, peak, chunks = cue
    key = (voice, tuple(chunks), rate, dur, peak)
    if key in _SPOKEN:
        return _SPOKEN[key]
    limit = int(round(dur * SR))
    pcm = _say_chunks(voice, chunks, rate)
    for _ in range(2):
        if len(pcm) <= limit:
            break
        rate = min(RATE_MAX, int(rate * FIT_MARGIN * len(pcm) / limit))
        pcm = _say_chunks(voice, chunks, rate)
    pcm = pcm[:limit]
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


def _main_render(directed_l3: bool) -> list[float]:
    buf = [0.0] * int(11.5 * SR)
    if SPEECH:
        _place(buf, 0.5, HELEN_L1)
        _whistle(buf, 3.5, 4.4, amp=SFX_PEAK)
        _place(buf, 4.7, HOLMES_L2)
        _place(buf, 9.0, HELEN_L3_DIRECTED if directed_l3 else HELEN_L3_FLAT)
        return buf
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
    if SPEECH:
        _place(buf, 0.0, HELEN_L3_DIRECTED if directed else HELEN_L3_FLAT)
        return buf
    if directed:
        _segment(buf, 0.0, 1.8, 200, target=330, syllable_hz=3.4, harmonics=4, swell=True)
    else:
        _segment(buf, 0.0, 1.8, 208, vibrato=False, syllable_hz=None, harmonics=3)
    return buf


def _cellar_render(directed_l1: bool) -> list[float]:
    buf = [0.0] * int(14.2 * SR)
    if SPEECH:
        _place(buf, 0.4, WATSON_L1_DIRECTED if directed_l1 else WATSON_L1_FLAT)
        _place(buf, 3.6, MERRYWEATHER_L2)
        _place(buf, 6.8, HOLMES_L3)
        _place(buf, 10.6, WATSON_L4)
        return buf
    if directed_l1:
        _segment(buf, 0.4, 3.0, 152, target=196, syllable_hz=3.6, harmonics=4, swell=True)
    else:
        _segment(buf, 0.4, 3.0, 152, vibrato=False, syllable_hz=None, harmonics=3)
    _segment(buf, 3.6, 6.2, 132, syllable_hz=3.0, harmonics=3)
    _segment(buf, 6.8, 10.0, 116, syllable_hz=2.8, harmonics=3)
    _segment(buf, 10.6, 13.8, 152, target=214, syllable_hz=3.3, harmonics=4, swell=True)
    return buf


RENDERS = {
    "speckled-band.wav": lambda: _main_render(directed_l3=False),
    "speckled-band-fixed.wav": lambda: _main_render(directed_l3=True),
    "speckled-band-l3-flat.wav": lambda: _ab_clip(directed=False),
    "speckled-band-l3-directed.wav": lambda: _ab_clip(directed=True),
    "red-headed-league.wav": lambda: _cellar_render(directed_l1=False),
    "red-headed-league-fixed.wav": lambda: _cellar_render(directed_l1=True),
}

EXPECTED_FRAMES = {
    "speckled-band.wav": 184000,
    "speckled-band-fixed.wav": 184000,
    "speckled-band-l3-flat.wav": 28800,
    "speckled-band-l3-directed.wav": 28800,
    "red-headed-league.wav": 227200,
    "red-headed-league-fixed.wav": 227200,
}


def main() -> None:
    ap = argparse.ArgumentParser(description="Regenerate StudioCast demo render assets")
    ap.add_argument("--out", type=Path, default=RENDERS_DIR, help="output directory")
    ap.add_argument("--verify", action="store_true", help="re-open each file and assert format/duration")
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    print(f"dialogue source: {'macOS say (local offline stand-in)' if SPEECH else 'synthetic tone beds'}")
    for name, build in RENDERS.items():
        _write(args.out / name, build(), normalize=not SPEECH)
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
