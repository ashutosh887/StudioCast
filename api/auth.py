"""Auth seam — gated, OFF the demo path.

The 90s demo endpoints stay unauthenticated. These helpers back the (new) user /
dashboard surface only. Two modes:

- **Clerk (prod):** when `CLERK_JWT_ISSUER` is set, verify the Clerk session JWT
  (RS256) against the instance JWKS. `sub` -> clerk_user_id.
- **Dev fallback:** when Clerk is NOT configured, accept a locally-signed HS256 token
  minted by `POST /auth/dev-login` (secret = `AUTH_DEV_SECRET`). Lets the dashboard be
  demoed/tested locally with no external service. The dev-login route is disabled once
  Clerk is configured, so prod has no backdoor.

EVENT-DAY: set `CLERK_JWT_ISSUER` (e.g. https://<slug>.clerk.accounts.dev) +
`CLERK_PUBLISHABLE_KEY`/`CLERK_SECRET_KEY`.
"""

from __future__ import annotations

import logging
import secrets
import time
from functools import lru_cache

from config import get_settings

logger = logging.getLogger("studiocast.auth")

ROLES = ("creator", "reviewer", "listener")

# The placeholder that ships in .env.example. A published constant is a forgeable signing key:
# with Clerk unconfigured, anyone who reads the repo could mint a token for any user id. So if
# the secret is still the placeholder we sign with a random per-process key instead.
PLACEHOLDER_DEV_SECRET = "studiocast-dev-secret-change-me-in-production-please"

CLOCK_LEEWAY_S = 10  # tolerate small clock skew between the venue laptop and Clerk
JWKS_CACHE_S = 600
JWKS_TIMEOUT_S = 10


class AuthError(Exception):
    pass


def clerk_configured() -> bool:
    return bool(get_settings().clerk_jwt_issuer)


@lru_cache
def _dev_secret() -> str:
    """Signing key for dev-login tokens.

    A configured secret is used as given. If it is still the published placeholder, generate an
    ephemeral one: dev tokens then stop working across a restart (fine — you just log in again),
    and a hosted instance without Clerk cannot be impersonated with a secret from the repo.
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
    # Cache the signing keys: without this every single request refetches the JWKS, which makes
    # auth as slow and as fragile as the network between the venue and Clerk.
    return jwt.PyJWKClient(
        f"{issuer}/.well-known/jwks.json",
        cache_keys=True,
        lifespan=JWKS_CACHE_S,
        timeout=JWKS_TIMEOUT_S,
    )


def verify_token(token: str) -> dict:
    """Return the token claims ({sub, email, name}) or raise AuthError.

    Each mode accepts exactly one algorithm — RS256 for Clerk, HS256 for dev — so a token signed
    with the wrong scheme is rejected rather than confused for the other mode.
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
