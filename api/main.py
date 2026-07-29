"""HTTP surface for StudioCast. Bearer arrives as `Authorization` or `X-StudioCast-Token`; hosted, the front door eats the first."""

import asyncio
import logging
import os
import re
import secrets
import tempfile
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from starlette.background import BackgroundTask

import audiomix
import audience
import config
import cover as cover_gen
import entitlements
import eval as evals
import metrics
import pipeline
import qc_live
import reportcard
import series
from cache import RENDERS_DIR
from config import get_settings
from db import USAGE_PUBLISH, USAGE_SIGN_IN, get_db, selected_backend
from jobs import StageFailed, store
import auth
from schemas import (
    AccessWindow,
    FeatureSpec,
    AnalyzeRequest,
    AuthToken,
    DashboardData,
    DemoScene,
    DevLoginRequest,
    FeedbackRequest,
    DirectRequest,
    JobCreated,
    MonthlyUsage,
    ProfileSync,
    PublishRequest,
    PublishResult,
    QCReport,
    QCRequest,
    RegenerateRequest,
    RewriteResult,
    RunMode,
    Chapter,
    ChapterRow,
    ChapterUpsert,
    Scene,
    Series,
    SeriesCreate,
    SeriesDetail,
    User,
    UserUpdate,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("studiocast.api")

settings = get_settings()


async def _seed_shares() -> None:
    """Publish the cached scenes into an empty store, because the hosted disk does not survive a restart."""
    from cache import key as cache_key, load_manifest
    from scenes import SCENES

    db = get_db()
    if await db.list_recent_shares(1):
        return
    entries = load_manifest().get("entries") or {}
    for scene in SCENES:
        if cache_key(scene["text"]) not in entries:
            continue
        try:
            await pipeline.publish(scene["text"], project_id=scene["slug"])
        except Exception:
            logger.exception("could not seed %s", scene["slug"])


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Close the operational store on shutdown, else the DB thread outlives the server and the port stays
    bound.
    """
    try:
        await _seed_shares()
    except Exception:
        logger.exception("share seeding failed")
    yield
    close = getattr(get_db(), "close", None)
    if close:
        await close()

app = FastAPI(title="StudioCast API", lifespan=lifespan)

_origins = [settings.public_base_url]
if config.mode() == "live":
    _origins.append("http://localhost:3000")

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys(o for o in _origins if o)),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

_SHORT_ID = re.compile(r"^[0-9a-f]{6,32}$")


def require_admin(x_admin_key: str | None = Header(default=None)) -> None:
    """Read gate. No-op with no key configured, so the public console panels keep answering."""
    if settings.admin_key and x_admin_key != settings.admin_key:
        raise HTTPException(status_code=401, detail="admin key required")


def require_admin_write(x_admin_key: str | None = Header(default=None)) -> None:
    """Write gate, which an unset key closes rather than opens.

    `require_admin` is deliberately a no-op without a key so the read-only panels work on the public
    URL. Applying that to the export meant anyone could write parquet into the deployed app's
    filesystem, so a write needs the key to exist and to match.
    """
    if not settings.admin_key:
        raise HTTPException(status_code=403, detail="export is disabled: ADMIN_KEY is not configured")
    if x_admin_key != settings.admin_key:
        raise HTTPException(status_code=401, detail="admin key required")


def _bearer(authorization: str | None) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="missing bearer token")
    return authorization.split(" ", 1)[1].strip()


async def current_claims(
    authorization: str | None = Header(default=None),
    x_studiocast_token: str | None = Header(default=None),
) -> dict:
    try:
        return auth.verify_token(_bearer(authorization or x_studiocast_token))
    except auth.AuthError:
        raise HTTPException(status_code=401, detail="invalid or expired token")


async def current_user(claims: dict = Depends(current_claims)) -> dict:
    db = get_db()
    return await db.get_user(claims["sub"]) or await db.upsert_user(
        claims["sub"], claims.get("email", ""), claims.get("name", ""), claims.get("image_url", "")
    )


async def optional_user(
    authorization: str | None = Header(default=None),
    x_studiocast_token: str | None = Header(default=None),
) -> dict | None:
    presented = authorization or x_studiocast_token
    if not presented:
        return None
    try:
        claims = auth.verify_token(_bearer(presented))
    except (auth.AuthError, HTTPException):
        return None
    db = get_db()
    return await db.get_user(claims["sub"]) or await db.upsert_user(claims["sub"], claims.get("email", ""), claims.get("name", ""))


async def _meter(clerk_user_id: str | None, kind: str, short_id: str | None = None) -> None:
    """Append one usage event, best effort and signed-in only. Metering can never fail the action it describes,
    and records a length only where the scene carries one.
    """
    if not clerk_user_id:
        return
    try:
        meta: dict = {}
        if short_id:
            scene = await get_db().peek_share(short_id) or {}
            meta = {"short_id": short_id, "duration_s": scene.get("duration_s")}
        await get_db().record_usage(clerk_user_id, kind, meta)
    except Exception:
        logger.exception("failed to record a %s usage event", kind)


def _mode_reason() -> str:
    """User-facing, so it names what happens rather than which variable is unset."""
    if config.mode() == "demo":
        if not settings.openai_api_key:
            return "Demo. The cached scenes answer. Live is unavailable until an API key is configured."
        return "Demo. The cached scenes answer, nothing is called and nothing is billed."
    return "Live. Every stage calls the real model and render, and it is billed."


def _run_mode() -> RunMode:
    return RunMode(mode=config.mode(), reason=_mode_reason(), live_available=bool(settings.openai_api_key))


@app.get("/health")
async def health() -> dict[str, object]:
    return {"status": "ok", "mode": config.mode(), "db_backend": selected_backend()}


@app.post("/analyze", response_model=JobCreated)
async def analyze(req: AnalyzeRequest) -> JobCreated:
    job = store.create("analyze")
    store.spawn(job, pipeline.analyze_run(job, req.text, req.fresh))
    return JobCreated(job_id=job.id)


@app.post("/direct", response_model=JobCreated)
async def direct(req: DirectRequest) -> JobCreated:
    job = store.create("direct")
    store.spawn(job, pipeline.direct_run(job, req.text, req.project_id, req.fresh))
    return JobCreated(job_id=job.id)


@app.post("/qc", response_model=JobCreated)
async def qc(req: QCRequest) -> JobCreated:
    job = store.create("qc")
    store.spawn(job, pipeline.qc_run(job, req.text or "", req.script_job_id, req.analysis_job_id, req.fresh))
    return JobCreated(job_id=job.id)


@app.post("/rewrite", response_model=RewriteResult)
async def rewrite(req: AnalyzeRequest) -> RewriteResult:
    try:
        return RewriteResult(**await pipeline.rewrite_run(req.text))
    except StageFailed as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@app.post("/regenerate", response_model=QCReport)
async def regenerate(req: RegenerateRequest) -> QCReport:
    try:
        qc = await pipeline.regenerate(req.text, req.line_id, req.qc_job_id, req.script_job_id)
    except pipeline.UnknownLine:
        raise HTTPException(status_code=404, detail="line not found in this scene")
    except StageFailed as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    await metrics.record_regenerate(qc, req.line_id, qc.get("render") or "regen")
    return QCReport(**qc)


@app.post("/qc/feedback")
async def qc_feedback(req: FeedbackRequest) -> dict:
    try:
        return await pipeline.feedback(req.text, req.line_id, req.action, req.qc_job_id)
    except pipeline.UnknownLine:
        raise HTTPException(status_code=404, detail="line not found in this scene")


@app.post("/publish", response_model=PublishResult)
async def publish(req: PublishRequest, user: dict | None = Depends(optional_user)) -> PublishResult:
    try:
        result = await pipeline.publish(req.text, req.project_id, owner_id=(user or {}).get("clerk_user_id"),
                                        qc_job_id=req.qc_job_id, script_job_id=req.script_job_id,
                                        title=req.title)
    except Exception:
        logger.exception("publish failed to persist share")
        raise HTTPException(status_code=503, detail="could not publish right now")
    await _meter((user or {}).get("clerk_user_id"), USAGE_PUBLISH, result["short_id"])
    return PublishResult(**result)


@app.get("/shares/{short_id}", response_model=Scene)
async def get_scene(short_id: str) -> Scene:
    scene = await get_db().get_share(short_id)
    if scene is None:
        raise HTTPException(status_code=404, detail="scene not found")
    try:
        return Scene(**scene)
    except Exception:
        logger.exception("stored share %s does not match Scene schema", short_id)
        raise HTTPException(status_code=500, detail="scene is corrupted")


@app.get("/shares/{short_id}/cover.svg")
async def scene_cover(short_id: str) -> Response:
    scene = await get_db().peek_share(short_id)
    title = scene["title"] if scene else "StudioCast"
    mood = scene["mood"] if scene else "neutral"
    return Response(
        content=cover_gen.svg(title, mood),
        media_type="image/svg+xml",
        headers={"Cache-Control": "public, max-age=300"},
    )


@app.get("/export/{short_id}")
async def export_scene(short_id: str):
    if not _SHORT_ID.match(short_id):
        raise HTTPException(status_code=400, detail="bad id")
    scene = await get_db().peek_share(short_id)
    if scene is None or not scene.get("render"):
        raise HTTPException(status_code=404, detail="nothing to export")
    src = RENDERS_DIR / scene["render"]
    if not src.resolve().is_relative_to(RENDERS_DIR.resolve()) or not src.exists():
        raise HTTPException(status_code=404, detail="render missing")
    safe = "".join(c for c in scene["title"] if c.isalnum() or c in " -_").strip() or "scene"
    stem = f"{safe} (Made with StudioCast)"

    ffmpeg = audiomix.binary()
    if ffmpeg:
        fd, tmp = tempfile.mkstemp(suffix=".mp3")
        os.close(fd)
        try:
            proc = await asyncio.create_subprocess_exec(
                ffmpeg, "-y", "-i", str(src),
                "-metadata", f"title={scene['title']}",
                "-metadata", "comment=Made with StudioCast",
                "-metadata", "artist=StudioCast", tmp,
                stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE,
            )
            _, err = await proc.communicate()
            if proc.returncode == 0:
                return FileResponse(tmp, media_type="audio/mpeg", filename=f"{stem}.mp3", background=BackgroundTask(os.remove, tmp))
            logger.warning("ffmpeg export failed (%s): %s", proc.returncode, err.decode()[:200])
        except Exception:
            logger.exception("mp3 export errored; falling back to wav")
        try:
            os.remove(tmp)
        except OSError:
            pass
    return FileResponse(src, media_type="audio/x-wav", filename=f"{stem}.wav")


@app.get("/voices")
async def voices(project_id: str = "demo") -> dict:
    return await get_db().get_voice_casts(project_id)


@app.get("/explore", response_model=list[Scene])
async def explore(limit: int = 24) -> list[Scene]:
    limit = max(1, min(limit, 60))
    rows = await get_db().list_recent_shares(limit)
    return [Scene(**s) for s in rows if s.get("render")]


def _require_series() -> None:
    if not series.enabled():
        raise HTTPException(status_code=404, detail="the series library is not enabled")


@app.get("/series", response_model=list[Series])
async def list_series(user: dict | None = Depends(optional_user)) -> list[Series]:
    _require_series()
    return [Series(**s) for s in await series.listing((user or {}).get("clerk_user_id"))]


@app.get("/chapters", response_model=list[ChapterRow])
async def list_chapters(user: dict | None = Depends(optional_user)) -> list[ChapterRow]:
    _require_series()
    return [ChapterRow(**c) for c in await series.chapter_listing((user or {}).get("clerk_user_id"))]


@app.post("/series", response_model=Series)
async def create_series(req: SeriesCreate, user: dict | None = Depends(optional_user)) -> Series:
    _require_series()
    row = await series.create(req.title, req.description, req.genre, (user or {}).get("clerk_user_id"))
    return Series(**row)


@app.get("/series/{series_id}", response_model=SeriesDetail)
async def get_series(series_id: str) -> SeriesDetail:
    _require_series()
    found = await series.detail(series_id)
    if not found:
        raise HTTPException(status_code=404, detail="no series with that id")
    return SeriesDetail(series=Series(**found["series"]), chapters=[Chapter(**c) for c in found["chapters"]])


@app.put("/series/{series_id}/chapters", response_model=Chapter)
async def save_chapter(series_id: str, req: ChapterUpsert) -> Chapter:
    _require_series()
    if not await series.detail(series_id):
        raise HTTPException(status_code=404, detail="no series with that id")
    return Chapter(**await series.save_chapter(series_id, req.model_dump()))


@app.get("/series/{series_id}/cover.svg")
async def series_cover(series_id: str) -> Response:
    _require_series()
    found = await series.detail(series_id)
    if not found:
        raise HTTPException(status_code=404, detail="no series with that id")
    return Response(content=series.cover_svg(found["series"]["title"]), media_type="image/svg+xml")


@app.post("/auth/dev-login", response_model=AuthToken)
async def dev_login(req: DevLoginRequest) -> AuthToken:
    if auth.clerk_configured():
        raise HTTPException(status_code=403, detail="dev login disabled; sign in with Clerk")
    if settings.dev_login_password:
        allowed = settings.dev_login_email.strip().lower()
        presented = req.email.strip().lower()
        if not secrets.compare_digest(presented, allowed) or not secrets.compare_digest(
            req.password, settings.dev_login_password
        ):
            raise HTTPException(status_code=401, detail="that email and password do not match an account")
    uid = "dev_" + re.sub(r"[^a-z0-9]", "", req.email.lower())[:24]
    user = await get_db().upsert_user(uid, req.email, req.name)
    await _meter(uid, USAGE_SIGN_IN)
    return AuthToken(token=auth.mint_dev_token(uid, req.email, req.name), user=User(**user))


@app.get("/auth/me", response_model=User)
async def auth_me(user: dict = Depends(current_user)) -> User:
    return User(**user)


@app.post("/auth/sync", response_model=User)
async def auth_sync(req: ProfileSync | None = None, claims: dict = Depends(current_claims)) -> User:
    profile = req or ProfileSync()
    known = await get_db().get_user(claims["sub"]) or {}
    user = await get_db().upsert_user(
        claims["sub"],
        claims.get("email") or profile.email or known.get("email", ""),
        known.get("name") or claims.get("name") or profile.name,
        claims.get("image_url") or profile.image_url or known.get("image_url", ""),
    )
    return User(**user)


@app.patch("/profile", response_model=User)
async def update_profile(req: UserUpdate, user: dict = Depends(current_user)) -> User:
    updated = await get_db().update_user_profile(user["clerk_user_id"], req.name, req.role)
    return User(**updated)


@app.get("/dashboard", response_model=DashboardData)
async def dashboard(user: dict = Depends(current_user)) -> DashboardData:
    db = get_db()
    scenes = [Scene(**s) for s in await db.get_user_scenes(user["clerk_user_id"])]
    return DashboardData(
        user=User(**user),
        scenes=scenes,
        total_scenes=len(scenes),
        total_views=sum(s.view_count for s in scenes),
        usage=MonthlyUsage(**await db.usage_this_month(user["clerk_user_id"])),
        access=AccessWindow(**entitlements.window()),
    )


@app.get("/scenes", response_model=list[DemoScene])
async def demo_scenes() -> list[DemoScene]:
    """The console's ready-made scenes, read from the cache so the button text and the fixture cannot drift."""
    from cache import load_manifest
    from scenes import SCENES

    order = {s["title"]: i for i, s in enumerate(SCENES)}
    entries = [e for e in load_manifest().get("entries", {}).values() if e.get("text")]
    entries.sort(key=lambda e: order.get(e.get("title", ""), len(order)))
    return [DemoScene(
        label=entry["title"].split(":")[0].strip(),
        note=_scene_note(entry.get("qc") or {}),
        text=entry["text"],
    ) for entry in entries]


def _scene_note(qc: dict) -> str:
    """Describes what this scene's report actually holds. The Producer's verdict is decided per request,
    so a cached entry has none and must not be quoted as if it did.
    """
    flags = qc.get("flags") or []
    verdict = (qc.get("summary") or {}).get("verdict")
    emotion = sum(1 for f in flags if f["type"] == "emotion")
    pacing = sum(1 for f in flags if f["type"] == "pacing")
    if not flags:
        return "every line agreed with its direction and sat in band"
    parts = []
    if emotion:
        parts.append(f"{emotion} line{'s' if emotion > 1 else ''} delivered against the direction")
    if pacing:
        parts.append(f"{pacing} outside the pace band")
    other = len(flags) - emotion - pacing
    if other:
        parts.append(f"{other} other flag{'s' if other > 1 else ''}")
    return f"{', '.join(parts)}, so the rule says {verdict or 'hold'}"


@app.get("/mode", response_model=RunMode)
async def get_mode() -> RunMode:
    return _run_mode()


@app.post("/mode", response_model=RunMode)
async def set_mode(req: RunMode, _: None = Depends(require_admin)) -> RunMode:
    """Flips the switch for the running process, so a rehearsal can change mode without a redeploy.

    Open while no key is configured, because the public console's toggle has to work. Setting
    ADMIN_KEY closes it, so a deployment cannot be flipped into billed live mode by a stranger.
    """
    settings.mode = req.mode
    return _run_mode()


@app.get("/access", response_model=AccessWindow)
async def access() -> AccessWindow:
    return AccessWindow(**entitlements.window())


@app.get("/features", response_model=FeatureSpec)
async def features() -> FeatureSpec:
    return FeatureSpec(
        personas=[{"id": p["id"], "label": p["label"], "rubric": p["rubric"]} for p in audience.PERSONAS],
        audience_panel=settings.audience_panel,
        audience_live_only=True,
        categories=list(reportcard.CATEGORIES),
        statuses=list(reportcard.STATUSES),
        lufs_target=reportcard.LUFS_TARGET,
        lufs_tolerance=reportcard.LUFS_TOLERANCE,
        wpm_low=qc_live.WPM_LOW,
        wpm_high=qc_live.WPM_HIGH,
        qc_report_card=settings.qc_report_card,
        series_library=settings.series_library,
        mode=config.mode(),
    )


@app.get("/metrics/summary", dependencies=[Depends(require_admin)])
async def metrics_summary() -> dict:
    return await metrics.summary()


@app.get("/metrics/catalog", dependencies=[Depends(require_admin)])
async def metrics_catalog() -> dict:
    """Catalog-level QC health: per-episode QC rolled up across every render."""
    return await metrics.catalog()


@app.post("/metrics/export", dependencies=[Depends(require_admin_write)])
async def metrics_export() -> dict:
    return await metrics.export_parquet()


@app.get("/evals/report", dependencies=[Depends(require_admin)])
async def evals_report() -> dict:
    return evals.run_eval()


@app.get("/jobs/{job_id}")
async def job_status(job_id: str) -> dict:
    job = store.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="job not found")
    return {"status": job.status, "result": job.result, "error": job.error}


@app.get("/jobs/{job_id}/stream")
async def job_stream(job_id: str) -> StreamingResponse:
    job = store.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="job not found")
    return StreamingResponse(
        store.stream(job),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )

RENDERS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/renders", StaticFiles(directory=RENDERS_DIR), name="renders")
