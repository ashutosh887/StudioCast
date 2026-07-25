"""Feature access. Every feature is open to every account until `all_access_until` passes."""

from __future__ import annotations

from datetime import date

from config import get_settings

FEATURES = ("analyze", "direct", "qc", "rewrite", "regenerate", "publish", "export", "metrics")

PLAN_FEATURES: dict[str, tuple[str, ...]] = {
    "free": ("analyze", "direct", "qc", "rewrite", "publish"),
    "creator": FEATURES,
    "studio": FEATURES,
}


def _until() -> date | None:
    raw = (get_settings().all_access_until or "").strip()
    if not raw:
        return None
    try:
        return date.fromisoformat(raw)
    except ValueError:
        return None


def active(today: date | None = None) -> bool:
    until = _until()
    return until is not None and (today or date.today()) <= until


def window(today: date | None = None) -> dict:
    until = _until()
    return {
        "all_access": active(today),
        "until": until.isoformat() if until else None,
        "reason": (
            "Every feature is open to every account during the launch window. "
            "Plans and roles are recorded but gate nothing."
            if active(today)
            else "Feature access follows the plan on the account."
        ),
    }


def entitled(feature: str, plan_tier: str = "free", today: date | None = None) -> bool:
    if active(today):
        return True
    return feature in PLAN_FEATURES.get(plan_tier, PLAN_FEATURES["free"])
