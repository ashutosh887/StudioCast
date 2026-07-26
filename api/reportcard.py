"""Derives the per-chapter QC report card from measurements the report already carries.

It reads the report and adds no measurement of its own, so a category with nothing behind it reports
not_measured rather than clean.
"""

from __future__ import annotations

LUFS_TARGET = -16.0
LUFS_TOLERANCE = 1.0
MAX_FINDINGS = 4

CATEGORIES = ("Emotion", "Pronunciation", "Continuity", "Pacing", "Loudness")
STATUSES = ("clean", "flagged", "not_measured")


def _row(category: str, status: str, findings: list[str]) -> dict:
    return {"category": category, "status": status, "findings": findings[:MAX_FINDINGS] + (
        [f"and {len(findings) - MAX_FINDINGS} more"] if len(findings) > MAX_FINDINGS else []
    )}


def _flags(report: dict, *types: str) -> list[dict]:
    return [f for f in report.get("flags") or [] if f.get("type") in types]


def _emotion(report: dict) -> dict:
    checks = {c["line_id"]: c for c in report.get("line_checks") or []}
    flagged = _flags(report, "emotion")
    if flagged:
        findings = []
        for f in flagged:
            c = checks.get(f["line_id"]) or {}
            directed, delivered = c.get("directed_emotion"), c.get("detected_emotion")
            if directed and delivered:
                said = f"Line {f['line_id']} directed: {directed} · delivered: {delivered}"
            else:
                said = f"Line {f['line_id']} {f['detail']}"
            if c.get("ser_basis") and c.get("audiollm_basis"):
                said += " (dual-path agreement)"
            findings.append(said)
        return _row("Emotion", "flagged", findings)
    if checks:
        return _row("Emotion", "clean", [f"{len(checks)} lines carry the directed emotion"])
    return _row("Emotion", "not_measured", ["no line was read for emotion"])


def _pronunciation(report: dict) -> dict:
    guides = report.get("pronunciation") or []
    ipa = {g["term"]: g["ipa"] for g in guides}
    flagged = _flags(report, "mispronunciation")
    if flagged:
        findings = []
        for f in flagged:
            fix = next((f" → IPA {ipa[t]}" for t in ipa if t.lower() in f["detail"].lower()), "")
            findings.append(f"Line {f['line_id']} {f['detail']}{fix}")
        return _row("Pronunciation", "flagged", findings)
    if guides:
        terms = ", ".join(g["term"] for g in guides[:3])
        said = "proper noun carries" if len(guides) == 1 else "proper nouns carry"
        return _row("Pronunciation", "clean", [f"{len(guides)} {said} an IPA guide: {terms}"])
    return _row("Pronunciation", "not_measured", ["no proper noun was checked"])


def _continuity(report: dict) -> dict:
    rows = report.get("voice_consistency") or []
    if not rows:
        return _row("Continuity", "not_measured", ["no character was tracked across the render"])
    drifted = [r for r in rows if r.get("cosine") is not None and not r.get("consistent")]
    if drifted:
        return _row("Continuity", "flagged", [
            f"{r['character']}'s voice drifts from its baseline (cosine {r['cosine']})" for r in drifted
        ])
    measured = [r for r in rows if r.get("cosine") is not None]
    held = sum(1 for r in rows if r.get("single_voice"))
    if measured:
        return _row("Continuity", "clean", [f"{len(measured)} characters hold one voice (cosine measured)"])
    return _row("Continuity", "not_measured", [
        f"{held} of {len(rows)} characters hold one voice across this chapter",
        "the cross-chapter cosine needs voice-embedding weights, which are not installed",
    ])


def _pacing(report: dict) -> dict:
    flagged = _flags(report, "pacing", "silence")
    if flagged:
        return _row("Pacing", "flagged", [f"Line {f['line_id']} {f['detail']}" for f in flagged])
    timeline = report.get("timeline") or []
    if timeline:
        return _row("Pacing", "clean", [f"{len(timeline)} lines sit inside the pacing band"])
    return _row("Pacing", "not_measured", ["no timeline was measured"])


def _loudness(report: dict) -> dict:
    lufs = report.get("lufs")
    if lufs is None:
        return _row("Loudness", "not_measured", ["loudness was not measured on this render"])
    if abs(lufs - LUFS_TARGET) <= LUFS_TOLERANCE:
        return _row("Loudness", "clean", [f"{lufs} LUFS · broadcast-ready"])
    side = "under" if lufs < LUFS_TARGET else "over"
    return _row("Loudness", "flagged", [f"{lufs} LUFS · {side} the {LUFS_TARGET:g} target"])


def build(report: dict) -> list[dict]:
    """One row per category, in the order a reviewer reads them."""
    return [_emotion(report), _pronunciation(report), _continuity(report), _pacing(report), _loudness(report)]
