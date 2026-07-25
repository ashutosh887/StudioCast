"""Cloudflare R2 blob seam — Tier-1 publish (S3-compatible via boto3).

Gated on the R2 creds being present; with none set, `upload_file` returns None and
`publish` keeps the local `/renders` filename (offline demo unchanged). Blobs live in
R2, never in the DB (object keys / public URLs only — KNOWLEDGE §10).

EVENT-DAY: create the bucket + public base URL; the endpoint is derived from the
account id below.
"""

from __future__ import annotations

import asyncio
import logging
import mimetypes
from functools import lru_cache
from pathlib import Path

from config import get_settings

logger = logging.getLogger("studiocast.storage")

# Publish awaits the upload, so an unbounded call here would stall the publish beat on stage.
# boto3's defaults are 60s connect + 60s read with retries — minutes on a flaky venue network.
CONNECT_TIMEOUT_S = 5
READ_TIMEOUT_S = 20
MAX_ATTEMPTS = 2
UPLOAD_CEILING_S = 30.0  # hard ceiling so the request returns even if the SDK does not


def available() -> bool:
    s = get_settings()
    return all([s.r2_account_id, s.r2_access_key_id, s.r2_secret_access_key, s.r2_bucket])


@lru_cache
def _client():
    import boto3
    from botocore.config import Config

    s = get_settings()
    return boto3.client(
        "s3",
        endpoint_url=f"https://{s.r2_account_id}.r2.cloudflarestorage.com",
        aws_access_key_id=s.r2_access_key_id,
        aws_secret_access_key=s.r2_secret_access_key,
        region_name="auto",
        config=Config(
            connect_timeout=CONNECT_TIMEOUT_S,
            read_timeout=READ_TIMEOUT_S,
            retries={"max_attempts": MAX_ATTEMPTS, "mode": "standard"},
        ),
    )


async def _bounded(put, object_key: str) -> str | None:
    """Run an upload with a hard ceiling; a failure or timeout degrades to the local render.

    Never raises: publish must succeed with local URLs rather than fail because a blob store is
    slow or unreachable.
    """
    try:
        return await asyncio.wait_for(asyncio.to_thread(put), timeout=UPLOAD_CEILING_S)
    except asyncio.TimeoutError:
        logger.warning("R2 upload for %s exceeded %ss; serving the local render instead", object_key, UPLOAD_CEILING_S)
        return None
    except Exception:
        logger.exception("R2 upload failed for %s", object_key)
        return None


def public_url(object_key: str) -> str | None:
    base = get_settings().r2_public_base_url.rstrip("/")
    return f"{base}/{object_key}" if base else None


async def upload_file(local_path: str | Path, object_key: str) -> str | None:
    if not available() or not Path(local_path).exists():
        return None

    def _put() -> str | None:
        content_type = mimetypes.guess_type(str(local_path))[0] or "application/octet-stream"
        _client().upload_file(str(local_path), get_settings().r2_bucket, object_key, ExtraArgs={"ContentType": content_type})
        return public_url(object_key)

    return await _bounded(_put, object_key)


async def upload_bytes(data: bytes, object_key: str, content_type: str) -> str | None:
    if not available():
        return None

    def _put() -> str | None:
        _client().put_object(Bucket=get_settings().r2_bucket, Key=object_key, Body=data, ContentType=content_type)
        return public_url(object_key)

    return await _bounded(_put, object_key)
