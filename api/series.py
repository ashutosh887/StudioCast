"""Series and chapter store for the library surface, behind SERIES_LIBRARY. Nothing here runs a stage."""

from __future__ import annotations

import time
import uuid

from config import get_settings
from db import get_db

COVER_HUES = (14, 172, 268, 322, 44)


def enabled() -> bool:
    return get_settings().series_library


def _id() -> str:
    return uuid.uuid4().hex


def cover_svg(title: str) -> str:
    """A deterministic mood cover, so a new series has art without calling an image model."""
    hue = COVER_HUES[sum(map(ord, title)) % len(COVER_HUES)]
    initial = (title.strip()[:1] or "S").upper()
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">'
        f'<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
        f'<stop offset="0" stop-color="hsl({hue} 62% 22%)"/>'
        f'<stop offset="1" stop-color="hsl({(hue + 28) % 360} 55% 9%)"/>'
        f"</linearGradient></defs>"
        f'<rect width="400" height="400" fill="url(#g)"/>'
        f'<text x="200" y="238" font-family="Georgia,serif" font-size="176" fill="hsl({hue} 40% 78%)" '
        f'text-anchor="middle">{initial}</text></svg>'
    )


async def create(title: str, description: str, genre: str, owner_id: str | None) -> dict:
    now = time.time()
    row = {"id": _id(), "owner_id": owner_id, "title": title, "description": description,
           "genre": genre, "cover_url": None, "created_at": now, "updated_at": now}
    await get_db().upsert_series(row)
    return row


async def detail(series_id: str) -> dict | None:
    db = get_db()
    row = await db.get_series(series_id)
    if not row:
        return None
    return {"series": row, "chapters": await db.list_chapters(series_id)}


async def listing(owner_id: str | None) -> list[dict]:
    return await get_db().list_series(owner_id)


async def chapter_listing(owner_id: str | None) -> list[dict]:
    """Every chapter across the series this caller can see, newest edit first, so drafts are reachable
    without opening each series in turn.
    """
    db = get_db()
    rows = []
    for row in await db.list_series(owner_id):
        for chapter in await db.list_chapters(row["id"]):
            rows.append({**chapter, "series_title": row["title"]})
    rows.sort(key=lambda c: c["updated_at"], reverse=True)
    return rows


async def claim(series_id: str, owner_id: str) -> None:
    await get_db().claim_series(series_id, owner_id)


async def save_chapter(series_id: str, patch: dict) -> dict:
    """Upsert one chapter. A missing id creates it at the end of the series, which is what autosave needs."""
    db = get_db()
    now = time.time()
    existing = await db.get_chapter(patch["id"]) if patch.get("id") else None
    if existing:
        row = {**existing, **{k: v for k, v in patch.items() if v is not None}, "updated_at": now}
    else:
        chapters = await db.list_chapters(series_id)
        row = {
            "id": patch.get("id") or _id(),
            "series_id": series_id,
            "chapter_index": patch.get("chapter_index") if patch.get("chapter_index") is not None else len(chapters),
            "title": patch.get("title") or f"Chapter {len(chapters) + 1}",
            "source_text": patch.get("source_text") or "",
            "status": patch.get("status") or "draft",
            "render_id": None,
            "qc_verdict": None,
            "share_id": None,
            "created_at": now,
            "updated_at": now,
        }
    await db.upsert_chapter(row)
    return row


async def mark(chapter_id: str, **fields) -> dict | None:
    """Move a chapter along the status ladder as stages finish."""
    db = get_db()
    row = await db.get_chapter(chapter_id)
    if not row:
        return None
    row = {**row, **fields, "updated_at": time.time()}
    await db.upsert_chapter(row)
    return row
