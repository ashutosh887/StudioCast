"""Entry point for hosted deployments. Resolves the host-injected port and binds 0.0.0.0."""

from __future__ import annotations

import os

PORT_VARS = ("DATABRICKS_APP_PORT", "PORT", "APP_PORT", "UVICORN_PORT")


def resolve_port(default: int = 8000) -> int:
    for var in PORT_VARS:
        raw = os.environ.get(var)
        if raw and raw.isdigit():
            return int(raw)
    return default


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=resolve_port(), workers=1, log_level="info")
