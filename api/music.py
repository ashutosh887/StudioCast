BEDS: dict[str, list[str]] = {
    "tension_bed.wav": ["tension", "tense", "suspense", "dread", "unease", "ominous", "eerie", "fear", "menace"],
    "warmth_bed.wav": ["warmth", "warm", "tender", "hope", "hopeful", "love", "gentle", "relief", "joy"],
    "action_bed.wav": ["action", "chase", "fight", "urgent", "driving", "frantic", "battle", "escape", "pursuit"],
    "ambient_bed.wav": ["ambient", "neutral", "calm", "quiet", "atmosphere", "background", "still", "reflective"],
}

_INDEX: dict[str, str] = {kw: bed for bed, kws in BEDS.items() for kw in kws}


def _tokens(text: str) -> list[str]:
    return "".join(c.lower() if c.isalnum() or c.isspace() else " " for c in text).split()


def match(cues: list[dict]) -> list[dict]:
    """Map each music cue's mood to the closest generated bed. `method` records whether it was lexical or embedding."""
    out: list[dict] = []
    for cue in cues:
        toks = _tokens(cue.get("mood", ""))
        hits: dict[str, int] = {}
        for t in toks:
            bed = _INDEX.get(t)
            if bed:
                hits[bed] = hits.get(bed, 0) + 1
        if hits:
            bed = max(hits, key=lambda b: hits[b])
            score = round(min(1.0, 0.6 + 0.4 * hits[bed]), 2)
        else:
            bed, score = "ambient_bed.wav", 0.3
        out.append({"at_line_id": cue.get("at_line_id"), "mood": cue.get("mood", ""), "matched_bed": bed, "score": score, "method": "lexical"})
    return out
