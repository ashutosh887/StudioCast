import json
import logging
import time
from functools import lru_cache
from pathlib import Path

from config import get_settings

logger = logging.getLogger("studiocast.db")

BASE = Path(__file__).resolve().parent

SCHEMA = """
CREATE TABLE IF NOT EXISTS qc_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  render_id TEXT, line_id TEXT, check_type TEXT,
  directed_value TEXT, detected_value TEXT,
  ser_conf REAL, audio_llm_conf REAL,
  human_action TEXT, acted_by TEXT, acted_at REAL
);
CREATE INDEX IF NOT EXISTS ix_qc_events_check ON qc_events(check_type);
CREATE INDEX IF NOT EXISTS ix_qc_events_acted ON qc_events(acted_at);
CREATE TABLE IF NOT EXISTS voice_casts (
  project_id TEXT, character_name TEXT, voice_id TEXT,
  casting_rationale TEXT, locked_at REAL,
  PRIMARY KEY (project_id, character_name)
);
CREATE TABLE IF NOT EXISTS shares (
  short_id TEXT PRIMARY KEY, payload TEXT, owner_id TEXT,
  view_count INTEGER DEFAULT 0, created_at REAL
);
CREATE TABLE IF NOT EXISTS qc_reports (
  id TEXT PRIMARY KEY, render_id TEXT, report TEXT,
  verdict TEXT, flags_count INTEGER, created_at REAL
);
CREATE TABLE IF NOT EXISTS users (
  clerk_user_id TEXT PRIMARY KEY,
  email TEXT, name TEXT, image_url TEXT,
  role TEXT DEFAULT 'creator', plan_tier TEXT DEFAULT 'free',
  created_at REAL
);
CREATE INDEX IF NOT EXISTS ix_shares_created ON shares(created_at DESC);
"""

# Postgres DDL for the Lakebase backend. Same tables, same column names and same value types
# as SQLite (epoch floats, not timestamptz) so every caller and the parquet export are
# byte-for-byte indifferent to which backend is running.
PG_SCHEMA = """
CREATE TABLE IF NOT EXISTS qc_events (
  id BIGSERIAL PRIMARY KEY,
  render_id TEXT, line_id TEXT, check_type TEXT,
  directed_value TEXT, detected_value TEXT,
  ser_conf DOUBLE PRECISION, audio_llm_conf DOUBLE PRECISION,
  human_action TEXT, acted_by TEXT, acted_at DOUBLE PRECISION
);
CREATE INDEX IF NOT EXISTS ix_qc_events_check ON qc_events(check_type);
CREATE INDEX IF NOT EXISTS ix_qc_events_acted ON qc_events(acted_at);
CREATE INDEX IF NOT EXISTS ix_qc_events_render ON qc_events(render_id, acted_by);
CREATE TABLE IF NOT EXISTS voice_casts (
  project_id TEXT, character_name TEXT, voice_id TEXT,
  casting_rationale TEXT, locked_at DOUBLE PRECISION,
  PRIMARY KEY (project_id, character_name)
);
CREATE TABLE IF NOT EXISTS shares (
  short_id TEXT PRIMARY KEY, payload JSONB, owner_id TEXT,
  view_count BIGINT DEFAULT 0, created_at DOUBLE PRECISION
);
CREATE INDEX IF NOT EXISTS ix_shares_owner ON shares(owner_id);
CREATE INDEX IF NOT EXISTS ix_shares_created ON shares(created_at DESC);
CREATE TABLE IF NOT EXISTS qc_reports (
  id TEXT PRIMARY KEY, render_id TEXT, report JSONB,
  verdict TEXT, flags_count INTEGER, created_at DOUBLE PRECISION
);
CREATE TABLE IF NOT EXISTS users (
  clerk_user_id TEXT PRIMARY KEY,
  email TEXT, name TEXT, image_url TEXT,
  role TEXT DEFAULT 'creator', plan_tier TEXT DEFAULT 'free',
  created_at DOUBLE PRECISION
);
"""


def _now() -> float:
    return time.time()


class SQLiteBackend:
    def __init__(self, path: str) -> None:
        self.path = path if path.startswith("/") else str(BASE / path)
        self._db = None
        self._loop = None

    async def _conn(self):
        """One long-lived connection per event loop.

        Production runs a single loop, so this is one pooled connection with WAL +
        busy_timeout (no per-op thread churn, no lock storms). It also re-opens if
        the running loop changes (e.g. across test cases), which a naive singleton
        can't survive.
        """
        import asyncio

        import aiosqlite

        loop = asyncio.get_running_loop()
        if self._db is None or self._loop is not loop:
            db = await aiosqlite.connect(self.path, timeout=5.0)
            db.row_factory = aiosqlite.Row
            await db.execute("PRAGMA journal_mode=WAL")
            await db.execute("PRAGMA synchronous=NORMAL")
            await db.execute("PRAGMA busy_timeout=5000")
            await db.executescript(SCHEMA)
            try:
                await db.execute("ALTER TABLE shares ADD COLUMN owner_id TEXT")
            except Exception:
                pass
            await db.execute("CREATE INDEX IF NOT EXISTS ix_shares_owner ON shares(owner_id)")
            await db.commit()
            self._db = db
            self._loop = loop
        return self._db

    async def close(self) -> None:
        """Release the pooled connection on shutdown.

        aiosqlite runs its connection on a non-daemon thread, so without this the process
        lingers after the server stops (port stays bound, Ctrl-C appears to hang). Only closes
        a connection owned by the *current* loop: awaiting close() on a connection bound to an
        already-closed loop would hang, which is strictly worse than letting it be reclaimed.
        """
        import asyncio

        if self._db is None:
            return
        try:
            if self._loop is asyncio.get_running_loop():
                await self._db.close()
        except Exception:
            logger.exception("failed to close the SQLite connection cleanly")
        finally:
            self._db = None
            self._loop = None

    async def clear_pipeline_events(self, render_id: str) -> None:
        db = await self._conn()
        await db.execute("DELETE FROM qc_events WHERE render_id=? AND acted_by='pipeline'", (render_id,))
        await db.commit()

    async def insert_qc_events(self, rows: list[dict]) -> int:
        if not rows:
            return 0
        db = await self._conn()
        await db.executemany(
            "INSERT INTO qc_events (render_id,line_id,check_type,directed_value,detected_value,ser_conf,audio_llm_conf,human_action,acted_by,acted_at)"
            " VALUES (:render_id,:line_id,:check_type,:directed_value,:detected_value,:ser_conf,:audio_llm_conf,:human_action,:acted_by,:acted_at)",
            rows,
        )
        await db.commit()
        return len(rows)

    async def fetch_qc_events(self, since: float | None = None, until: float | None = None) -> list[dict]:
        db = await self._conn()
        q = "SELECT * FROM qc_events WHERE 1=1"
        args: list = []
        if since is not None:
            q += " AND acted_at >= ?"
            args.append(since)
        if until is not None:
            q += " AND acted_at <= ?"
            args.append(until)
        q += " ORDER BY acted_at"
        cur = await db.execute(q, args)
        return [dict(r) for r in await cur.fetchall()]

    async def upsert_voice_cast(self, project_id: str, character_name: str, voice_id: str, rationale: str) -> None:
        db = await self._conn()
        await db.execute(
            "INSERT INTO voice_casts (project_id,character_name,voice_id,casting_rationale,locked_at) VALUES (?,?,?,?,?)"
            " ON CONFLICT(project_id,character_name) DO UPDATE SET voice_id=excluded.voice_id, casting_rationale=excluded.casting_rationale",
            (project_id, character_name, voice_id, rationale, _now()),
        )
        await db.commit()

    async def get_voice_casts(self, project_id: str) -> dict[str, str]:
        db = await self._conn()
        cur = await db.execute("SELECT character_name, voice_id FROM voice_casts WHERE project_id=?", (project_id,))
        return {r["character_name"]: r["voice_id"] for r in await cur.fetchall()}

    async def create_share(self, short_id: str, payload: dict, owner_id: str | None = None) -> None:
        db = await self._conn()
        await db.execute(
            "INSERT OR REPLACE INTO shares (short_id,payload,owner_id,view_count,created_at) VALUES (?,?,?,COALESCE((SELECT view_count FROM shares WHERE short_id=?),0),?)",
            (short_id, json.dumps(payload), owner_id, short_id, _now()),
        )
        await db.commit()

    async def upsert_user(self, clerk_user_id: str, email: str, name: str = "", image_url: str = "") -> dict:
        db = await self._conn()
        await db.execute(
            "INSERT INTO users (clerk_user_id,email,name,image_url,created_at) VALUES (?,?,?,?,?)"
            " ON CONFLICT(clerk_user_id) DO UPDATE SET email=excluded.email, name=excluded.name, image_url=excluded.image_url",
            (clerk_user_id, email, name, image_url, _now()),
        )
        await db.commit()
        return await self.get_user(clerk_user_id)

    async def get_user(self, clerk_user_id: str) -> dict | None:
        db = await self._conn()
        cur = await db.execute("SELECT * FROM users WHERE clerk_user_id=?", (clerk_user_id,))
        row = await cur.fetchone()
        return dict(row) if row else None

    async def update_user_profile(self, clerk_user_id: str, name: str | None, role: str | None) -> dict | None:
        db = await self._conn()
        if name is not None:
            await db.execute("UPDATE users SET name=? WHERE clerk_user_id=?", (name, clerk_user_id))
        if role is not None:
            await db.execute("UPDATE users SET role=? WHERE clerk_user_id=?", (role, clerk_user_id))
        await db.commit()
        return await self.get_user(clerk_user_id)

    async def get_user_scenes(self, owner_id: str) -> list[dict]:
        db = await self._conn()
        cur = await db.execute("SELECT payload, view_count FROM shares WHERE owner_id=? ORDER BY created_at DESC", (owner_id,))
        out = []
        for row in await cur.fetchall():
            data = json.loads(row["payload"])
            data["view_count"] = row["view_count"]
            out.append(data)
        return out

    async def list_recent_shares(self, limit: int = 24) -> list[dict]:
        db = await self._conn()
        cur = await db.execute("SELECT payload, view_count FROM shares ORDER BY created_at DESC LIMIT ?", (limit,))
        out = []
        for row in await cur.fetchall():
            data = json.loads(row["payload"])
            data["view_count"] = row["view_count"]
            out.append(data)
        return out

    async def peek_share(self, short_id: str) -> dict | None:
        db = await self._conn()
        cur = await db.execute("SELECT payload, view_count FROM shares WHERE short_id=?", (short_id,))
        row = await cur.fetchone()
        if not row:
            return None
        data = json.loads(row["payload"])
        data["view_count"] = row["view_count"]
        return data

    async def get_share(self, short_id: str) -> dict | None:
        db = await self._conn()
        await db.execute("UPDATE shares SET view_count=view_count+1 WHERE short_id=?", (short_id,))
        await db.commit()
        return await self.peek_share(short_id)

    async def save_qc_report(self, render_id: str, report: dict) -> None:
        db = await self._conn()
        await db.execute(
            "INSERT OR REPLACE INTO qc_reports (id,render_id,report,verdict,flags_count,created_at) VALUES (?,?,?,?,?,?)",
            (render_id, render_id, json.dumps(report), report["summary"]["verdict"], len(report.get("flags", [])), _now()),
        )
        await db.commit()

    async def list_qc_reports(self, limit: int = 200) -> list[dict]:
        db = await self._conn()
        cur = await db.execute(
            "SELECT render_id, report, verdict, flags_count, created_at FROM qc_reports ORDER BY created_at DESC LIMIT ?",
            (limit,),
        )
        rows = []
        for row in await cur.fetchall():
            item = dict(row)
            item["report"] = json.loads(item["report"]) if isinstance(item["report"], str) else item["report"]
            rows.append(item)
        return rows


class MongoBackend:
    """PyMongo Async backend (never Motor). Gated on MONGODB_URI; mirrors SQLiteBackend."""

    def __init__(self, uri: str) -> None:
        from pymongo import AsyncMongoClient

        self._client = AsyncMongoClient(uri)
        self.db = self._client.get_database("studiocast")
        self._indexed = False

    async def close(self) -> None:
        try:
            await self._client.close()
        except Exception:
            logger.exception("failed to close the Mongo client cleanly")

    async def _ensure(self) -> None:
        if self._indexed:
            return
        await self.db.shares.create_index("short_id", unique=True)
        await self.db.qc_events.create_index("acted_at")
        await self.db.qc_events.create_index("check_type")
        await self.db.voice_casts.create_index([("project_id", 1), ("character_name", 1)], unique=True)
        await self.db.users.create_index("clerk_user_id", unique=True)
        await self.db.shares.create_index("owner_id")
        self._indexed = True

    async def clear_pipeline_events(self, render_id: str) -> None:
        await self._ensure()
        await self.db.qc_events.delete_many({"render_id": render_id, "acted_by": "pipeline"})

    async def insert_qc_events(self, rows: list[dict]) -> int:
        if not rows:
            return 0
        await self._ensure()
        await self.db.qc_events.insert_many(rows)
        return len(rows)

    async def fetch_qc_events(self, since: float | None = None, until: float | None = None) -> list[dict]:
        q: dict = {}
        if since is not None or until is not None:
            q["acted_at"] = {}
            if since is not None:
                q["acted_at"]["$gte"] = since
            if until is not None:
                q["acted_at"]["$lte"] = until
        cur = self.db.qc_events.find(q, {"_id": 0}).sort("acted_at", 1)
        return [d async for d in cur]

    async def upsert_voice_cast(self, project_id: str, character_name: str, voice_id: str, rationale: str) -> None:
        await self.db.voice_casts.update_one(
            {"project_id": project_id, "character_name": character_name},
            {"$set": {"voice_id": voice_id, "casting_rationale": rationale, "locked_at": _now()}},
            upsert=True,
        )

    async def get_voice_casts(self, project_id: str) -> dict[str, str]:
        cur = self.db.voice_casts.find({"project_id": project_id})
        return {d["character_name"]: d["voice_id"] async for d in cur}

    async def create_share(self, short_id: str, payload: dict, owner_id: str | None = None) -> None:
        await self._ensure()
        await self.db.shares.update_one(
            {"short_id": short_id},
            {"$set": {"payload": payload, "owner_id": owner_id}, "$setOnInsert": {"view_count": 0, "created_at": _now()}},
            upsert=True,
        )

    async def upsert_user(self, clerk_user_id: str, email: str, name: str = "", image_url: str = "") -> dict:
        await self._ensure()
        await self.db.users.update_one(
            {"clerk_user_id": clerk_user_id},
            {"$set": {"email": email, "name": name, "image_url": image_url},
             "$setOnInsert": {"role": "creator", "plan_tier": "free", "created_at": _now()}},
            upsert=True,
        )
        return await self.get_user(clerk_user_id)

    async def get_user(self, clerk_user_id: str) -> dict | None:
        doc = await self.db.users.find_one({"clerk_user_id": clerk_user_id}, {"_id": 0})
        return dict(doc) if doc else None

    async def update_user_profile(self, clerk_user_id: str, name: str | None, role: str | None) -> dict | None:
        changes = {k: v for k, v in {"name": name, "role": role}.items() if v is not None}
        if changes:
            await self.db.users.update_one({"clerk_user_id": clerk_user_id}, {"$set": changes})
        return await self.get_user(clerk_user_id)

    async def get_user_scenes(self, owner_id: str) -> list[dict]:
        cur = self.db.shares.find({"owner_id": owner_id}).sort("created_at", -1)
        out = []
        async for doc in cur:
            data = dict(doc["payload"])
            data["view_count"] = doc.get("view_count", 0)
            out.append(data)
        return out

    async def list_recent_shares(self, limit: int = 24) -> list[dict]:
        cur = self.db.shares.find().sort("created_at", -1).limit(limit)
        out = []
        async for doc in cur:
            data = dict(doc["payload"])
            data["view_count"] = doc.get("view_count", 0)
            out.append(data)
        return out

    async def peek_share(self, short_id: str) -> dict | None:
        doc = await self.db.shares.find_one({"short_id": short_id})
        if not doc:
            return None
        data = dict(doc["payload"])
        data["view_count"] = doc.get("view_count", 0)
        return data

    async def get_share(self, short_id: str) -> dict | None:
        from pymongo import ReturnDocument

        doc = await self.db.shares.find_one_and_update(
            {"short_id": short_id}, {"$inc": {"view_count": 1}}, return_document=ReturnDocument.AFTER
        )
        if not doc:
            return None
        data = dict(doc["payload"])
        data["view_count"] = doc["view_count"]
        return data

    async def save_qc_report(self, render_id: str, report: dict) -> None:
        await self.db.qc_reports.update_one(
            {"_id": render_id},
            {"$set": {"render_id": render_id, "report": report, "verdict": report["summary"]["verdict"], "flags_count": len(report.get("flags", [])), "created_at": _now()}},
            upsert=True,
        )

    async def list_qc_reports(self, limit: int = 200) -> list[dict]:
        await self._ensure()
        cursor = self.db.qc_reports.find({}, {"_id": 0}).sort("created_at", -1).limit(limit)
        return [doc async for doc in cursor]


class PostgresBackend:
    """Postgres backend — the operational store when everything runs on Databricks.

    Databricks Lakebase is managed Postgres (OLTP), so it plugs in here by DSN and needs no
    other change. Deliberately NOT a Databricks SQL warehouse: that is OLAP, where a share-page
    read or a voice-lock lookup costs seconds instead of milliseconds. The lakehouse stays the
    analytical sink, fed by the parquet export.

    Mirrors SQLiteBackend method-for-method and value-for-value (epoch floats, same keys), so
    swapping DB_BACKEND cannot change an API response.
    """

    def __init__(self, dsn: str) -> None:
        self.dsn = dsn
        self._pool = None
        self._ready = False

    async def _p(self):
        from psycopg.rows import dict_row
        from psycopg_pool import AsyncConnectionPool

        if self._pool is None:
            self._pool = AsyncConnectionPool(
                self.dsn, min_size=1, max_size=8, open=False, kwargs={"row_factory": dict_row}
            )
            await self._pool.open(wait=True, timeout=15)
        if not self._ready:
            async with self._pool.connection() as conn:
                await conn.execute(PG_SCHEMA)
            self._ready = True
        return self._pool

    async def close(self) -> None:
        if self._pool is None:
            return
        try:
            await self._pool.close()
        except Exception:
            logger.exception("failed to close the Postgres pool cleanly")
        finally:
            self._pool, self._ready = None, False

    async def _exec(self, sql: str, args: tuple = ()) -> None:
        pool = await self._p()
        async with pool.connection() as conn:
            await conn.execute(sql, args)

    async def _rows(self, sql: str, args: tuple = ()) -> list[dict]:
        pool = await self._p()
        async with pool.connection() as conn:
            cur = await conn.execute(sql, args)
            return list(await cur.fetchall())

    @staticmethod
    def _payload(row: dict) -> dict:
        data = row["payload"]
        data = json.loads(data) if isinstance(data, str) else dict(data)
        data["view_count"] = row["view_count"]
        return data

    async def clear_pipeline_events(self, render_id: str) -> None:
        await self._exec("DELETE FROM qc_events WHERE render_id=%s AND acted_by='pipeline'", (render_id,))

    async def insert_qc_events(self, rows: list[dict]) -> int:
        if not rows:
            return 0
        pool = await self._p()
        cols = ["render_id", "line_id", "check_type", "directed_value", "detected_value",
                "ser_conf", "audio_llm_conf", "human_action", "acted_by", "acted_at"]
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.executemany(
                    f"INSERT INTO qc_events ({','.join(cols)}) VALUES ({','.join(['%s'] * len(cols))})",
                    [tuple(r.get(c) for c in cols) for r in rows],
                )
        return len(rows)

    async def fetch_qc_events(self, since: float | None = None, until: float | None = None) -> list[dict]:
        q, args = "SELECT * FROM qc_events WHERE TRUE", []
        if since is not None:
            q += " AND acted_at >= %s"
            args.append(since)
        if until is not None:
            q += " AND acted_at <= %s"
            args.append(until)
        return await self._rows(q + " ORDER BY acted_at", tuple(args))

    async def upsert_voice_cast(self, project_id: str, character_name: str, voice_id: str, rationale: str) -> None:
        await self._exec(
            "INSERT INTO voice_casts (project_id,character_name,voice_id,casting_rationale,locked_at)"
            " VALUES (%s,%s,%s,%s,%s)"
            " ON CONFLICT (project_id,character_name) DO UPDATE SET voice_id=EXCLUDED.voice_id,"
            " casting_rationale=EXCLUDED.casting_rationale",
            (project_id, character_name, voice_id, rationale, _now()),
        )

    async def get_voice_casts(self, project_id: str) -> dict[str, str]:
        rows = await self._rows("SELECT character_name, voice_id FROM voice_casts WHERE project_id=%s", (project_id,))
        return {r["character_name"]: r["voice_id"] for r in rows}

    async def create_share(self, short_id: str, payload: dict, owner_id: str | None = None) -> None:
        await self._exec(
            "INSERT INTO shares (short_id,payload,owner_id,view_count,created_at) VALUES (%s,%s,%s,0,%s)"
            " ON CONFLICT (short_id) DO UPDATE SET payload=EXCLUDED.payload, owner_id=EXCLUDED.owner_id,"
            " created_at=EXCLUDED.created_at",  # view_count is deliberately preserved on republish
            (short_id, json.dumps(payload), owner_id, _now()),
        )

    async def upsert_user(self, clerk_user_id: str, email: str, name: str = "", image_url: str = "") -> dict:
        await self._exec(
            "INSERT INTO users (clerk_user_id,email,name,image_url,created_at) VALUES (%s,%s,%s,%s,%s)"
            " ON CONFLICT (clerk_user_id) DO UPDATE SET email=EXCLUDED.email, name=EXCLUDED.name,"
            " image_url=EXCLUDED.image_url",
            (clerk_user_id, email, name, image_url, _now()),
        )
        return await self.get_user(clerk_user_id)

    async def get_user(self, clerk_user_id: str) -> dict | None:
        rows = await self._rows("SELECT * FROM users WHERE clerk_user_id=%s", (clerk_user_id,))
        return rows[0] if rows else None

    async def update_user_profile(self, clerk_user_id: str, name: str | None, role: str | None) -> dict | None:
        if name is not None:
            await self._exec("UPDATE users SET name=%s WHERE clerk_user_id=%s", (name, clerk_user_id))
        if role is not None:
            await self._exec("UPDATE users SET role=%s WHERE clerk_user_id=%s", (role, clerk_user_id))
        return await self.get_user(clerk_user_id)

    async def get_user_scenes(self, owner_id: str) -> list[dict]:
        rows = await self._rows(
            "SELECT payload, view_count FROM shares WHERE owner_id=%s ORDER BY created_at DESC", (owner_id,)
        )
        return [self._payload(r) for r in rows]

    async def list_recent_shares(self, limit: int = 24) -> list[dict]:
        rows = await self._rows("SELECT payload, view_count FROM shares ORDER BY created_at DESC LIMIT %s", (limit,))
        return [self._payload(r) for r in rows]

    async def peek_share(self, short_id: str) -> dict | None:
        rows = await self._rows("SELECT payload, view_count FROM shares WHERE short_id=%s", (short_id,))
        return self._payload(rows[0]) if rows else None

    async def get_share(self, short_id: str) -> dict | None:
        # One round trip: count the view and return the counted row together.
        rows = await self._rows(
            "UPDATE shares SET view_count=view_count+1 WHERE short_id=%s RETURNING payload, view_count", (short_id,)
        )
        return self._payload(rows[0]) if rows else None

    async def save_qc_report(self, render_id: str, report: dict) -> None:
        await self._exec(
            "INSERT INTO qc_reports (id,render_id,report,verdict,flags_count,created_at) VALUES (%s,%s,%s,%s,%s,%s)"
            " ON CONFLICT (id) DO UPDATE SET report=EXCLUDED.report, verdict=EXCLUDED.verdict,"
            " flags_count=EXCLUDED.flags_count, created_at=EXCLUDED.created_at",
            (render_id, render_id, json.dumps(report), report["summary"]["verdict"], len(report.get("flags", [])), _now()),
        )

    async def list_qc_reports(self, limit: int = 200) -> list[dict]:
        rows = await self._rows(
            "SELECT render_id, report, verdict, flags_count, created_at FROM qc_reports"
            " ORDER BY created_at DESC LIMIT %s",
            (limit,),
        )
        for row in rows:
            if isinstance(row["report"], str):
                row["report"] = json.loads(row["report"])
        return rows


@lru_cache
def get_db():
    settings = get_settings()
    if settings.db_backend in {"postgres", "lakebase"} and settings.postgres_uri:
        return PostgresBackend(settings.postgres_uri)
    if settings.db_backend == "mongo" and settings.mongodb_uri:
        return MongoBackend(settings.mongodb_uri)
    return SQLiteBackend(settings.sqlite_path)
