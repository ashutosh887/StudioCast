DICTIONARY: dict[str, tuple[str, str]] = {
    "holmes": ("hoʊmz", "HOHMZ"),
    "sherlock": ("ˈʃɜːrlɒk", "SHUR-lok"),
    "watson": ("ˈwɒtsən", "WOT-suhn"),
    "roylott": ("ˈrɔɪlət", "ROY-luht"),
    "moran": ("məˈrɑːn", "muh-RAHN"),
    "adder": ("ˈædər", "AD-er"),
    "dracula": ("ˈdrækjʊlə", "DRAK-yuu-luh"),
    "harker": ("ˈhɑːrkər", "HAR-ker"),
    "carfax": ("ˈkɑːrfæks", "KAR-faks"),
    "transylvania": ("ˌtrænsɪlˈveɪniə", "tran-sil-VAY-nee-uh"),
}


def _terms(text: str) -> list[str]:
    seen: list[str] = []
    for raw in "".join(c if c.isalnum() or c.isspace() else " " for c in text).split():
        low = raw.lower()
        if low in DICTIONARY and low not in seen:
            seen.append(low)
    return seen


def proper_nouns(text: str) -> list[str]:
    """The lexicon terms present in this line, for restricting CER to names."""
    return [low.capitalize() for low in _terms(text)]


def guides(text: str, line_id: str | None = None, limit: int = 4) -> list[dict]:
    """Proper-noun IPA plus a plain respelling for the terms most likely to be mispronounced."""
    out: list[dict] = []
    for low in _terms(text)[:limit]:
        ipa, respell = DICTIONARY[low]
        out.append({"line_id": line_id, "term": low.capitalize(), "ipa": ipa, "respelling": respell})
    return out
