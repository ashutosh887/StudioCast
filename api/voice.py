"""Casting consistency and pairwise voice separation, both measured or left null.

`voice_distinctiveness` used to ship four hand-authored cosines (0.41, 0.46, 0.38, 0.44) that no
code could produce and no dependency could compute. A speaker-embedding cosine needs weights this
repo does not carry, so `cosine` stays None exactly as it does in `consistency`, and what ships
instead is the separation this repo CAN measure: mean F0 per speaker, read off the rendered lines by
`prosody`, with the rung recorded in `basis`. It is named for what it is, not dressed up as an
embedding distance.
"""

from __future__ import annotations

import wave
from itertools import combinations

import prosody

F0_SEPARATION_REF = 60.0
DISTINCT_HZ = 18.0


def _segment(render_path: str, start_s: float, end_s: float) -> bytes:
    import io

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


def distinctiveness(render_path: str | None, timeline: list[dict]) -> list[dict]:
    """Pairwise speaker separation in Hz, measured off the render. Empty when there is nothing to
    measure, so no pair is ever reported without the audio behind it."""
    if not render_path or not timeline:
        return []
    pitch: dict[str, list[float]] = {}
    for entry in timeline:
        name = entry.get("character") or ""
        if not name:
            continue
        try:
            feats = prosody.features(_segment(render_path, entry["start_s"], entry["end_s"]))
        except (OSError, wave.Error, KeyError):
            continue
        if feats.get("f0_mean"):
            pitch.setdefault(name, []).append(feats["f0_mean"])
    mean_f0 = {n: sum(v) / len(v) for n, v in pitch.items() if v}
    out: list[dict] = []
    for a, b in combinations(mean_f0, 2):
        gap = abs(mean_f0[a] - mean_f0[b])
        out.append({
            "pair": f"{a} ↔ {b}",
            "cosine": None,
            "f0_separation_hz": round(gap, 1),
            "basis": "prosody",
            "distinct": gap >= DISTINCT_HZ,
        })
    return out


def consistency(script: dict) -> list[dict]:
    """Per-character voice consistency. Offline we can honestly verify only
    casting presence — every speaking character is cast to a non-empty voice_id
    (a character who speaks but was never cast is flagged inconsistent); the
    per-character embedding cosine is null until event-day Resemblyzer runs over
    the rendered lines. `cosine` stays None here rather than being fabricated."""
    counts: dict[str, int] = {}
    order: list[str] = []
    voice_by_char: dict[str, str] = {c["name"]: c.get("voice_id", "") for c in script.get("characters", [])}
    for line in script.get("lines", []):
        name = line.get("character", "")
        if name not in counts:
            order.append(name)
        counts[name] = counts.get(name, 0) + 1
    out: list[dict] = []
    for name in order:
        cast = bool(voice_by_char.get(name))
        out.append({
            "character": name,
            "lines": counts[name],
            "single_voice": cast,
            "cosine": None,
            "consistent": cast,
        })
    return out
