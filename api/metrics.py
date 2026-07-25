import asyncio
import logging
import time
import uuid
from collections import Counter
from pathlib import Path

# Must stay a main-thread import: initialising pyarrow inside a request handler segfaults a
# later export from another thread.
import pyarrow as pa
import pyarrow.parquet as pq

from config import get_settings
from db import get_db

logger = logging.getLogger("studiocast.metrics")

EXPORTS = Path(__file__).resolve().parent / "exports"

PODCAST_LUFS = -16.0
LUFS_TOLERANCE = 2.0


def _export_dir() -> Path:
    """Where flywheel parquet lands. Configurable so it can target a mounted Volume with no code change."""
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
    verdict = report.get("producer")
    if verdict:
        rows.append(
            {
                "render_id": render_id,
                "line_id": None,
                "check_type": "producer_decision",
                "directed_value": report["summary"]["verdict"],
                "detected_value": verdict["decision"],
                "ser_conf": None,
                "audio_llm_conf": None,
                "human_action": "overruled_rule" if verdict["overruled_rule"] else "upheld_rule",
                "acted_by": f"producer:{verdict['source']}",
                "acted_at": now,
            }
        )
    return rows


async def record_qc(report: dict, render_id: str) -> None:
    import tracking

    await tracking.log_qc_run(report, render_id)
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


async def record_feedback(report: dict, line_id: str, render_id: str, action: str) -> None:
    """A reviewer agreeing or disagreeing with a flag. The other half of the training triple.

    Regeneration was the only human action recorded, so "every flag and every accept or reject" was
    a claim the flywheel did not back. This row is what makes a disagreement learnable.
    """
    try:
        check = next((c for c in report["line_checks"] if c["line_id"] == line_id), None)
        await get_db().insert_qc_events(
            [
                {
                    "render_id": render_id,
                    "line_id": line_id,
                    "check_type": "human_review",
                    "directed_value": check["directed_emotion"] if check else None,
                    "detected_value": check["detected_emotion"] if check else None,
                    "ser_conf": None,
                    "audio_llm_conf": None,
                    "human_action": action,
                    "acted_by": "reviewer",
                    "acted_at": time.time(),
                }
            ]
        )
    except Exception:
        logger.exception("failed to record %s for line %s", action, line_id)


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


def _render_row(item: dict) -> dict:
    """One QC'd render, flattened to the columns a catalog dashboard needs."""
    report = item.get("report") or {}
    checks = report.get("line_checks") or []
    flags = report.get("flags") or []
    agreed = sum(1 for c in checks if c.get("emotion_agreement"))
    wpms = [c["wpm"] for c in checks if c.get("wpm")]
    lufs = report.get("lufs")
    return {
        "render_id": item.get("render_id"),
        "verdict": item.get("verdict"),
        "lines_total": len(checks),
        "lines_flagged": len({f.get("line_id") for f in flags}),
        "flags_total": item.get("flags_count") or len(flags),
        "emotion_agreement_rate": round(agreed / len(checks), 3) if checks else None,
        "mean_wpm": round(sum(wpms) / len(wpms), 1) if wpms else None,
        "lufs": lufs,
        "loudness_in_spec": (abs(lufs - PODCAST_LUFS) <= LUFS_TOLERANCE) if isinstance(lufs, (int, float)) else None,
        "regenerated_lines": len(report.get("regenerated_line_ids") or []),
        "producer_decision": (report.get("producer") or {}).get("decision"),
        "producer_confidence": (report.get("producer") or {}).get("confidence"),
        "producer_overruled_rule": (report.get("producer") or {}).get("overruled_rule"),
        "producer_source": (report.get("producer") or {}).get("source"),
        "producer_reasoning": (report.get("producer") or {}).get("reasoning"),
        "created_at": item.get("created_at"),
    }


async def catalog() -> dict:
    """Roll every QC'd render into one catalog-health view: the aggregate the lakehouse export is built to
    feed.
    """
    db = get_db()
    reports = await db.list_qc_reports()
    rows = [_render_row(r) for r in reports]
    held = [r for r in rows if r["verdict"] == "hold"]
    rates = [r["emotion_agreement_rate"] for r in rows if r["emotion_agreement_rate"] is not None]
    in_spec = [r["loudness_in_spec"] for r in rows if r["loudness_in_spec"] is not None]
    flag_types = Counter(
        f.get("type")
        for item in reports
        for f in ((item.get("report") or {}).get("flags") or [])
    )
    overruled = [r for r in rows if r["producer_overruled_rule"]]
    return {
        "renders": len(rows),
        "held": len(held),
        "producer_decisions": dict(Counter(r["producer_decision"] for r in rows if r["producer_decision"])),
        "producer_overruled_rule": len(overruled),
        "publish_rate": round((len(rows) - len(held)) / len(rows), 3) if rows else None,
        "lines_total": sum(r["lines_total"] for r in rows),
        "lines_flagged": sum(r["lines_flagged"] for r in rows),
        "emotion_agreement_rate": round(sum(rates) / len(rates), 3) if rates else None,
        "loudness_in_spec_rate": round(sum(in_spec) / len(in_spec), 3) if in_spec else None,
        "by_flag_type": dict(flag_types),
        "renders_detail": rows,
    }


EVENT_SCHEMA = pa.schema([
    ("render_id", pa.string()),
    ("line_id", pa.string()),
    ("check_type", pa.string()),
    ("directed_value", pa.string()),
    ("detected_value", pa.string()),
    ("ser_conf", pa.float64()),
    ("audio_llm_conf", pa.float64()),
    ("human_action", pa.string()),
    ("acted_by", pa.string()),
    ("acted_at", pa.float64()),
])
RENDER_SCHEMA = pa.schema([
    ("render_id", pa.string()),
    ("verdict", pa.string()),
    ("lines_total", pa.int64()),
    ("lines_flagged", pa.int64()),
    ("flags_total", pa.int64()),
    ("emotion_agreement_rate", pa.float64()),
    ("mean_wpm", pa.float64()),
    ("lufs", pa.float64()),
    ("loudness_in_spec", pa.bool_()),
    ("regenerated_lines", pa.int64()),
    ("producer_decision", pa.string()),
    ("producer_confidence", pa.string()),
    ("producer_overruled_rule", pa.bool_()),
    ("producer_source", pa.string()),
    ("producer_reasoning", pa.string()),
    ("created_at", pa.float64()),
])


def _write_parquet(rows: list[dict], schema: pa.Schema, path: Path) -> None:
    """Explicit schema, not inference: an all-null column would be written as parquet null type, and Delta
    refuses to merge null into DOUBLE on COPY INTO.
    """
    table = pa.table({f.name: [r.get(f.name) for r in rows] for f in schema}, schema=schema)
    pq.write_table(table, path)


async def export_parquet(since: float | None = None, until: float | None = None) -> dict:
    """Write the flywheel to parquet: the qc_events fact table plus a per-render rollup. Writes run off the
    event loop so a large export cannot stall in-flight SSE.
    """
    db = get_db()
    events = await db.fetch_qc_events(since, until)
    rollup = [_render_row(r) for r in await db.list_qc_reports()]

    out_dir = _export_dir()
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = f"{int(time.time())}_{uuid.uuid4().hex[:8]}"
    path = out_dir / f"qc_events_{stamp}.parquet"
    roll_path = out_dir / f"qc_renders_{stamp}.parquet"

    await asyncio.to_thread(_write_parquet, events, EVENT_SCHEMA, path)
    await asyncio.to_thread(_write_parquet, rollup, RENDER_SCHEMA, roll_path)
    return {"rows": len(events), "path": str(path), "rollup_rows": len(rollup), "rollup_path": str(roll_path)}
