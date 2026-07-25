def consistency(script: dict) -> list[dict]:
    """Per-character voice consistency. Offline we can honestly verify only
    casting presence — every speaking character is cast to a non-empty voice_id
    (a character who speaks but was never cast is flagged inconsistent); the
    per-character embedding cosine is null until event-day Resemblyzer runs over
    the rendered lines. `cosine` stays None here rather than being fabricated."""
    counts: dict[str, int] = {}
    order: list[str] = []
    voice_by_char: dict[str, str] = {c["name"]: c.get("voice_id", "") for c in script.get("characters", [])}
    for line in script.get("lines", []):
        name = line.get("character", "")
        if name not in counts:
            order.append(name)
        counts[name] = counts.get(name, 0) + 1
    out: list[dict] = []
    for name in order:
        cast = bool(voice_by_char.get(name))
        out.append({
            "character": name,
            "lines": counts[name],
            "single_voice": cast,
            "cosine": None,
            "consistent": cast,
        })
    return out
