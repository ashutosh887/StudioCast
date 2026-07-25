BANK: dict[str, list[str]] = {
    "train_whistle.wav": ["train", "whistle", "steam", "locomotive", "railway", "station"],
    "door_slam.wav": ["door", "slam", "slammed", "bang", "shut"],
    "footsteps.wav": ["footstep", "footsteps", "steps", "walking", "pacing", "approaching"],
    "thunder.wav": ["thunder", "storm", "lightning", "rumble", "rain"],
    "glass_break.wav": ["glass", "shatter", "shattered", "break", "smash", "window"],
    "clock_chime.wav": ["clock", "chime", "bell", "toll", "midnight", "strikes"],
    "wind_howl.wav": ["wind", "howl", "howling", "gust", "gale", "draught"],
    "fire_crackle.wav": ["fire", "crackle", "hearth", "flames", "fireplace", "embers"],
}

_INDEX: dict[str, str] = {kw: asset for asset, kws in BANK.items() for kw in kws}


def _tokens(text: str) -> list[str]:
    return "".join(c.lower() if c.isalnum() or c.isspace() else " " for c in text).split()


def match(cues: list[dict], limit: int | None = None) -> list[dict]:
    """Map each spotted SFX cue to the closest asset in a CC0 bank. Offline this
    is a lexical overlap score; event-day the same seam runs CLAP text↔audio
    cosine over the real freesound bank (`method` says which produced the score)."""
    out: list[dict] = []
    for cue in cues:
        toks = _tokens(cue.get("description", ""))
        hits: dict[str, int] = {}
        for t in toks:
            asset = _INDEX.get(t)
            if asset:
                hits[asset] = hits.get(asset, 0) + 1
        if not toks or not hits:
            out.append({"after_line_id": cue.get("after_line_id"), "description": cue.get("description", ""), "matched_asset": None, "score": 0.0, "method": "lexical"})
            continue
        asset = max(hits, key=lambda a: hits[a])
        score = round(min(1.0, hits[asset] / max(len(set(toks)), 1) + 0.4 * (hits[asset] > 0)), 2)
        out.append({"after_line_id": cue.get("after_line_id"), "description": cue.get("description", ""), "matched_asset": asset, "score": score, "method": "lexical"})
    return out[:limit] if limit is not None else out
