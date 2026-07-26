"""Put the two demo scenes back on the renders that can carry a measurable flaw, and drop stale entries.

Capturing the demo pair on neural TTS overwrote their audio and removed the flat line the dual-path
check needs. This restores their committed entries and deletes anything the manifest no longer names.
"""

import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from cache import MANIFEST, RENDERS_DIR, key  # noqa: E402
from scenes import SCENES  # noqa: E402


def main() -> None:
    committed = json.loads(
        subprocess.run(["git", "show", "HEAD:api/cache/manifest.json"],
                       cwd=MANIFEST.parents[2], capture_output=True, text=True, check=True).stdout
    )["entries"]
    manifest = json.loads(MANIFEST.read_text())
    wanted = {key(s["text"]): s for s in SCENES}

    for scene in (s for s in SCENES if not s.get("capture", True)):
        k = key(scene["text"])
        if k in committed:
            manifest["entries"][k] = {**committed[k], "text": scene["text"]}
            print(f"restored {scene['slug']} from the committed manifest")

    stale = [k for k in manifest["entries"] if k not in wanted]
    for k in stale:
        print(f"dropped {manifest['entries'][k]['title']}: no longer in scenes.py")
        manifest["entries"].pop(k)

    MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")

    for scene in (s for s in SCENES if not s.get("capture", True)):
        for wav in RENDERS_DIR.glob(f"{scene['slug']}*.wav"):
            wav.unlink()
            print(f"removed {wav.name} so gen_renders rebuilds it")

    print(f"\n{len(manifest['entries'])} entries; now run gen_renders.py and gen_hero_panel.py")


if __name__ == "__main__":
    main()
