from schemas import Emotion

VALENCE: dict[str, float] = {
    "happy": 0.8,
    "surprise": 0.3,
    "neutral": 0.0,
    "fear": -0.6,
    "sad": -0.7,
    "disgust": -0.6,
    "angry": -0.8,
}

LEXICON: dict[str, list[str]] = {
    "happy": ["joy", "joyful", "delight", "delighted", "glad", "smiled", "smile", "laugh", "laughed", "laughter", "happy", "happiness", "cheer", "cheerful", "relief", "relieved", "grateful", "hope", "hopeful", "warm", "wonderful", "elated", "thrilled", "beamed"],
    "sad": ["sad", "sorrow", "sorrowful", "grief", "grieved", "wept", "weeping", "weep", "tears", "cried", "mourn", "mournful", "lonely", "loss", "lost", "despair", "heartbroken", "melancholy", "gloom", "empty", "aching"],
    "angry": ["angry", "anger", "furious", "fury", "rage", "enraged", "seething", "snarled", "snapped", "shouted", "yelled", "wrath", "irritated", "resent", "resentment", "hatred", "hate", "spat", "glared", "clenched"],
    "fear": ["afraid", "fear", "feared", "fearful", "terror", "terrified", "dread", "dreaded", "panic", "panicked", "frightened", "trembled", "trembling", "shaking", "horror", "horrified", "scared", "anxious", "nervous"],
    "surprise": ["suddenly", "surprise", "surprised", "startled", "gasped", "gasp", "astonished", "astonishment", "shocked", "stunned", "unexpected", "amazed", "wonder", "abruptly"],
    "disgust": ["disgust", "disgusted", "revolted", "revulsion", "sickened", "nauseated", "loathing", "repulsed", "repugnant", "vile", "foul", "rotten", "stench", "grotesque", "putrid"],
}

_INDEX: dict[str, str] = {word: emo for emo, words in LEXICON.items() for word in words}


def _tokens(text: str) -> list[str]:
    return "".join(c.lower() if c.isalnum() or c.isspace() else " " for c in text).split()


def classify(text: str) -> tuple[Emotion, float]:
    """Deterministic lexicon emotion classifier for text — the offline tie-breaker
    that complements the audio SER path, and the shippable component the eval
    harness scores against a human-labeled set."""
    counts: dict[str, int] = {}
    for tok in _tokens(text):
        emo = _INDEX.get(tok)
        if emo:
            counts[emo] = counts.get(emo, 0) + 1
    if not counts:
        return "neutral", 0.0
    best = max(counts, key=lambda e: (counts[e], -list(LEXICON).index(e)))
    return best, VALENCE[best]
