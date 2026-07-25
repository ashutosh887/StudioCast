"""Auth seam, gated and off the demo path. Clerk JWT when configured, locally-signed dev token otherwise."""

from __future__ import annotations

import logging
import secrets
import time
from functools import lru_cache

from config import get_settings

logger = logging.getLogger("studiocast.auth")

ROLES = ("creator", "reviewer", "listener")

PLACEHOLDER_DEV_SECRET = "studiocast-dev-secret-change-me-in-production-please"

CLOCK_LEEWAY_S = 10
JWKS_CACHE_S = 600
JWKS_TIMEOUT_S = 10


class AuthError(Exception):
    pass


def clerk_configured() -> bool:
    return bool(get_settings().clerk_jwt_issuer)


@lru_cache
def _dev_secret() -> str:
    """Signing key for dev-login tokens. The published placeholder is swapped for an ephemeral one, so a hosted
    instance cannot be impersonated with a secret read out of the repo.
    """
    configured = get_settings().auth_dev_secret
    if configured and configured != PLACEHOLDER_DEV_SECRET:
        return configured
    logger.warning(
        "AUTH_DEV_SECRET is unset or still the placeholder — signing dev-login tokens with an "
        "ephemeral per-process key. Set AUTH_DEV_SECRET (or configure Clerk) for stable sessions."
    )
    return secrets.token_urlsafe(32)


def mint_dev_token(clerk_user_id: str, email: str, name: str = "") -> str:
    import jwt

    now = int(time.time())
    payload = {"sub": clerk_user_id, "email": email, "name": name, "iat": now, "exp": now + 7 * 24 * 3600}
    return jwt.encode(payload, _dev_secret(), algorithm="HS256")


@lru_cache
def _jwks_client():
    import jwt

    issuer = get_settings().clerk_jwt_issuer.rstrip("/")
    return jwt.PyJWKClient(
        f"{issuer}/.well-known/jwks.json",
        cache_keys=True,
        lifespan=JWKS_CACHE_S,
        timeout=JWKS_TIMEOUT_S,
    )


def verify_token(token: str) -> dict:
    """Return the token claims or raise AuthError. Each mode accepts exactly one algorithm, RS256 for Clerk and
    HS256 for dev, so a token signed the other way is rejected rather than confused.
    """
    import jwt

    s = get_settings()
    try:
        if clerk_configured():
            key = _jwks_client().get_signing_key_from_jwt(token).key
            claims = jwt.decode(
                token,
                key,
                algorithms=["RS256"],
                issuer=s.clerk_jwt_issuer.rstrip("/"),
                leeway=CLOCK_LEEWAY_S,
                options={"verify_aud": False, "require": ["exp", "sub"]},
            )
        else:
            claims = jwt.decode(
                token,
                _dev_secret(),
                algorithms=["HS256"],
                leeway=CLOCK_LEEWAY_S,
                options={"require": ["exp", "sub"]},
            )
    except Exception as exc:
        raise AuthError(str(exc)) from exc
    if not claims.get("sub"):
        raise AuthError("token missing subject")
    return claims
