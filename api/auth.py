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
import time
from functools import lru_cache

from config import get_settings

logger = logging.getLogger("studiocast.auth")

ROLES = ("creator", "reviewer", "listener")


class AuthError(Exception):
    pass


def clerk_configured() -> bool:
    return bool(get_settings().clerk_jwt_issuer)


def mint_dev_token(clerk_user_id: str, email: str, name: str = "") -> str:
    import jwt

    s = get_settings()
    payload = {"sub": clerk_user_id, "email": email, "name": name, "iat": int(time.time()), "exp": int(time.time()) + 7 * 24 * 3600}
    return jwt.encode(payload, s.auth_dev_secret, algorithm="HS256")


@lru_cache
def _jwks_client():
    import jwt

    issuer = get_settings().clerk_jwt_issuer.rstrip("/")
    return jwt.PyJWKClient(f"{issuer}/.well-known/jwks.json")


def verify_token(token: str) -> dict:
    """Return the token claims ({sub, email, name}) or raise AuthError."""
    import jwt

    s = get_settings()
    try:
        if clerk_configured():
            key = _jwks_client().get_signing_key_from_jwt(token).key
            claims = jwt.decode(token, key, algorithms=["RS256"], issuer=s.clerk_jwt_issuer.rstrip("/"), options={"verify_aud": False})
        else:
            claims = jwt.decode(token, s.auth_dev_secret, algorithms=["HS256"])
    except Exception as exc:
        raise AuthError(str(exc)) from exc
    if not claims.get("sub"):
        raise AuthError("token missing subject")
    return claims
