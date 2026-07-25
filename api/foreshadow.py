STOP = {
    "the", "and", "was", "that", "with", "for", "her", "his", "she", "him", "they", "you",
    "not", "but", "had", "have", "has", "were", "are", "this", "which", "when", "then",
    "there", "their", "them", "from", "into", "over", "been", "would", "could", "should",
    "what", "who", "whom", "will", "shall", "your", "mine", "ours", "its", "our", "out",
    "about", "after", "before", "again", "still", "very", "much", "more", "most", "some",
    "any", "all", "one", "two", "said", "says", "say", "upon", "than", "them", "these",
    "those", "here", "how", "why", "where", "such", "only", "own", "too", "now", "yet",
}


def _sentences(text: str) -> list[str]:
    out: list[str] = []
    buf = ""
    for ch in text:
        buf += ch
        if ch in ".!?":
            s = buf.strip()
            if s:
                out.append(s)
            buf = ""
    tail = buf.strip()
    if tail:
        out.append(tail)
    return out


def _content(sentence: str) -> list[str]:
    toks = "".join(c.lower() if c.isalnum() or c.isspace() else " " for c in sentence).split()
    return [t for t in toks if len(t) >= 5 and t not in STOP]


def track(text: str, limit: int = 3) -> list[dict]:
    """Heuristic setup->payoff tracker: distinctive content words planted early
    that recur later read as paid-off threads; those that never return read as
    open. A lexical approximation offline; the live Director grounds it event-day."""
    sents = _sentences(text)
    if len(sents) < 2:
        return []
    first_seen: dict[str, int] = {}
    last_seen: dict[str, int] = {}
    for i, s in enumerate(sents):
        for w in _content(s):
            first_seen.setdefault(w, i)
            last_seen[w] = i

    pairs: list[dict] = []
    seen_words: set[str] = set()
    early_cut = max(1, len(sents) // 2)
    for w, i in sorted(first_seen.items(), key=lambda kv: kv[1]):
        if i >= early_cut or w in seen_words:
            continue
        j = last_seen[w]
        if j > i:
            pairs.append({"setup": sents[i][:120], "payoff": sents[j][:120], "status": "paid_off"})
            seen_words.add(w)
        else:
            pairs.append({"setup": sents[i][:120], "payoff": None, "status": "open"})
            seen_words.add(w)
        if len(pairs) >= limit:
            break
    return pairs
