import logging
import time
import uuid
from collections import Counter
from pathlib import Path

from config import get_settings
from db import get_db

logger = logging.getLogger("studiocast.metrics")

EXPORTS = Path(__file__).resolve().parent / "exports"


def _export_dir() -> Path:
    """Where flywheel parquet lands. Configurable so it can target a mounted
    Databricks Volume / DBFS path without any code change (defaults to ./exports)."""
    configured = get_settings().export_dir
    return Path(configured) if configured else EXPORTS


def _rows_from_report(report: dict, render_id: str) -> list[dict]:
    now = time.time()
    flagged = set(report["summary"]["flagged_line_ids"])
    rows = []
    for c in report["line_checks"]:
        rows.append(
            {
                "render_id": render_id,
                "line_id": c["line_id"],
                "check_type": "emotion_mismatch" if not c["emotion_agreement"] else "emotion_ok",
                "directed_value": c["directed_emotion"],
                "detected_value": c["detected_emotion"],
                "ser_conf": None,
                "audio_llm_conf": None,
                "human_action": "flagged" if c["line_id"] in flagged else "passed",
                "acted_by": "pipeline",
                "acted_at": now,
            }
        )
    return rows


async def record_qc(report: dict, render_id: str) -> None:
    try:
        db = get_db()
        # Idempotent per render: re-running QC on the same (cached) scene must not
        # duplicate its pipeline events, or the flywheel totals inflate on replay.
        await db.clear_pipeline_events(render_id)
        await db.insert_qc_events(_rows_from_report(report, render_id))
        await db.save_qc_report(render_id, report)
    except Exception:
        logger.exception("failed to record QC events for render %s", render_id)


async def record_regenerate(report: dict, line_id: str, render_id: str) -> None:
    try:
        check = next((c for c in report["line_checks"] if c["line_id"] == line_id), None)
        db = get_db()
        await db.insert_qc_events(
            [
                {
                    "render_id": render_id,
                    "line_id": line_id,
                    "check_type": "regeneration",
                    "directed_value": check["directed_emotion"] if check else None,
                    "detected_value": check["detected_emotion"] if check else None,
                    "ser_conf": None,
                    "audio_llm_conf": None,
                    "human_action": "regenerated",
                    "acted_by": "reviewer",
                    "acted_at": time.time(),
                }
            ]
        )
    except Exception:
        logger.exception("failed to record regenerate event for line %s", line_id)


async def summary() -> dict:
    db = get_db()
    events = await db.fetch_qc_events()
    by_action = Counter(e["human_action"] for e in events)
    by_check = Counter(e["check_type"] for e in events)
    emotion = [e for e in events if str(e["check_type"]).startswith("emotion")]
    ok = sum(1 for e in emotion if e["check_type"] == "emotion_ok")
    return {
        "total_events": len(events),
        "by_action": dict(by_action),
        "by_check": dict(by_check),
        "emotion_agreement_rate": round(ok / len(emotion), 3) if emotion else None,
        "regenerated": by_action.get("regenerated", 0),
    }


async def export_parquet(since: float | None = None, until: float | None = None) -> dict:
    import pyarrow as pa
    import pyarrow.parquet as pq

    db = get_db()
    events = await db.fetch_qc_events(since, until)
    out_dir = _export_dir()
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"qc_events_{int(time.time())}_{uuid.uuid4().hex[:8]}.parquet"
    columns = ["render_id", "line_id", "check_type", "directed_value", "detected_value", "ser_conf", "audio_llm_conf", "human_action", "acted_by", "acted_at"]
    table = pa.table({c: [e.get(c) for e in events] for c in columns}) if events else pa.table({c: [] for c in columns})
    pq.write_table(table, path)
    return {"rows": len(events), "path": str(path)}
