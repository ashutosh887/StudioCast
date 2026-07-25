BEDS: dict[str, list[str]] = {
    "tension_bed.mp3": ["tension", "tense", "suspense", "dread", "unease", "ominous", "eerie", "fear", "menace"],
    "warmth_bed.mp3": ["warmth", "warm", "tender", "hope", "hopeful", "love", "gentle", "relief", "joy"],
    "action_bed.mp3": ["action", "chase", "fight", "urgent", "driving", "frantic", "battle", "escape", "pursuit"],
    "ambient_bed.mp3": ["ambient", "neutral", "calm", "quiet", "atmosphere", "background", "still", "reflective"],
}

_INDEX: dict[str, str] = {kw: bed for bed, kws in BEDS.items() for kw in kws}


def _tokens(text: str) -> list[str]:
    return "".join(c.lower() if c.isalnum() or c.isspace() else " " for c in text).split()


def match(cues: list[dict]) -> list[dict]:
    """Map each music cue's mood to the closest CC0 mood bed. Lexical overlap
    offline over a 4-bed library; the same seam runs mood-embedding similarity
    over a larger bed catalogue event-day (`method` records which)."""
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
            bed, score = "ambient_bed.mp3", 0.3
        out.append({"at_line_id": cue.get("at_line_id"), "mood": cue.get("mood", ""), "matched_bed": bed, "score": score, "method": "lexical"})
    return out
