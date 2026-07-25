"""Restore each captured scene's render from the live-* file the capture actually produced.

capture_live copies its output to a stable name. Anything that later rewrites that name, a stand-in
build or a stray --force, loses the real audio while the manifest still describes it. This puts it back
without spending a render.
"""

import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from cache import MANIFEST, RENDERS_DIR, key  # noqa: E402
from scenes import SCENES  # noqa: E402


def main() -> None:
    entries = json.loads(MANIFEST.read_text())["entries"]
    restored = 0
    for scene in (s for s in SCENES if s.get("capture", True)):
        entry = entries.get(key(scene["text"]))
        if not entry:
            continue
        slug = scene["slug"]
        pairs = [(RENDERS_DIR / f"live-{key(slug + '-flawed')[:16]}.wav", RENDERS_DIR / entry["render"])]
        fixed = sorted(RENDERS_DIR.glob(f"live-{key(slug + '-fixed')[:16]}-*.wav"))
        fixed = [f for f in fixed if not f.name.endswith("-dialogue.wav")]
        if fixed and entry.get("render_fixed"):
            pairs.append((fixed[0], RENDERS_DIR / entry["render_fixed"]))
        for src, dst in pairs:
            if not src.exists():
                print(f"{slug}: missing {src.name}, cannot restore {dst.name}")
                continue
            if dst.exists() and dst.stat().st_size == src.stat().st_size:
                continue
            shutil.copyfile(src, dst)
            print(f"{slug}: restored {dst.name} from {src.name}")
            restored += 1
    print(f"\nrestored {restored} render(s)")


if __name__ == "__main__":
    main()
