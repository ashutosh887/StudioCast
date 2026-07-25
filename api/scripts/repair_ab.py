"""Point each cached A/B at a line QC actually flagged, and cut the clips from the audio already on disk.

The flat take is a nudge, not a guarantee, so the line the renderer was told to underplay is not always the
line that failed. This repairs captured entries without spending another render.
"""

import json
import sys
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from cache import MANIFEST, RENDERS_DIR  # noqa: E402


def _clip(render: str, timing: dict, out_name: str) -> str | None:
    src = RENDERS_DIR / render
    if not src.exists():
        return None
    with wave.open(str(src)) as w:
        rate, n = w.getframerate(), w.getnframes()
        w.setpos(min(int(timing["start_s"] * rate), n))
        frames = w.readframes(max(0, min(int((timing["end_s"] - timing["start_s"]) * rate), n)))
        params = w.getparams()
    with wave.open(str(RENDERS_DIR / out_name), "wb") as out:
        out.setparams(params)
        out.writeframes(frames)
    return out_name


def main() -> None:
    manifest = json.loads(MANIFEST.read_text())
    changed = 0
    for entry in manifest["entries"].values():
        qc = entry["qc"]
        caught = [f["line_id"] for f in qc.get("flags") or [] if f["type"] == "emotion"]
        current = (qc.get("ab_demo") or {}).get("line_id")
        if current in caught:
            continue
        if not caught:
            if qc.get("ab_demo"):
                qc["ab_demo"] = None
                changed += 1
                print(f"{entry['title']}: no emotion flag, so no A/B is claimed")
            continue
        line_id = caught[0]
        timing = next((t for t in qc["timeline"] if t["line_id"] == line_id), None)
        check = next((c for c in qc["line_checks"] if c["line_id"] == line_id), None)
        if not timing or not check or not entry.get("render_fixed"):
            continue
        slug = entry["render"].removesuffix(".wav")
        flat = _clip(entry["render"], timing, f"{slug}-{line_id}-flat.wav")
        directed = _clip(entry["render_fixed"], timing, f"{slug}-{line_id}-directed.wav")
        if not flat or not directed:
            continue
        qc["ab_demo"] = {
            "line_id": line_id,
            "directed_emotion": check["directed_emotion"],
            "flat_render": flat,
            "directed_render": directed,
        }
        changed += 1
        print(f"{entry['title']}: A/B now follows {line_id} ({current or 'none'} was not flagged)")

    MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"\nrepaired {changed} entr(ies)")


if __name__ == "__main__":
    main()
