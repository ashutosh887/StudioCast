"""Publish every cached scene so the explore feed and the share pages have something real to show.

Runs in demo mode: publish reads the same cached entry the console does, so a seeded scene and a scene
you publish by hand are the same object. View counts are left alone, because an invented listen count is
a fabricated engagement number and this repo does not ship those.
"""

import asyncio
import os
import sys
from pathlib import Path

os.environ["MODE"] = "demo"
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pipeline  # noqa: E402
from cache import load_manifest  # noqa: E402
from db import get_db  # noqa: E402
from scenes import SCENES  # noqa: E402


async def main() -> None:
    entries = load_manifest()["entries"]
    if not entries:
        raise SystemExit("no cached scenes to publish; run capture_live first")

    db = get_db()
    published = 0
    from cache import key

    for scene in SCENES:
        if key(scene["text"]) not in entries:
            print(f"skip {scene['slug']}: not in the manifest")
            continue
        short_id = (await pipeline.publish(scene["text"], project_id=scene["slug"]))["short_id"]
        stored = await db.peek_share(short_id)
        print(f"{scene['slug']:20} -> /scene/{short_id}  verdict={stored['verdict']:9} {stored.get('duration_s')}s")
        published += 1

    feed = await db.list_recent_shares(24)
    print(f"\npublished {published}; explore now lists {len(feed)}")
    await db.close()


if __name__ == "__main__":
    asyncio.run(main())
