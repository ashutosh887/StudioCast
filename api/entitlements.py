"""Who may use what. Every feature is open to every account until `all_access_until` passes.

This build ships no payment path and no quota, so gating by plan would refuse work the product
cannot yet sell. Rather than delete the role and plan fields and lose the model, the open period is
made explicit and dated: while the window is open `entitled` answers True for everyone and `window`
says why, and the day it lapses the same call falls back to `PLAN_FEATURES` with no other change.

The date is the only switch. Set `ALL_ACCESS_UNTIL=` to an empty string to hand gating back to the
plan matrix immediately.
"""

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
