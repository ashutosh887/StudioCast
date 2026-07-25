import math

SAMPLES = 24

CONTROL: dict[str, list[float]] = {
    "Rags to Riches": [-1.0, 1.0],
    "Tragedy": [1.0, -1.0],
    "Man in a Hole": [0.6, -1.0, 0.8],
    "Icarus": [-0.6, 1.0, -0.8],
    "Cinderella": [-0.5, 0.8, -0.4, 1.0],
    "Oedipus": [0.5, -0.8, 0.4, -1.0],
}


def _interp(points: list[float], n: int) -> list[float]:
    if len(points) == 1:
        return [points[0]] * n
    out = []
    last = len(points) - 1
    for i in range(n):
        pos = i / (n - 1) * last
        lo = int(math.floor(pos))
        hi = min(lo + 1, last)
        frac = pos - lo
        out.append(points[lo] * (1 - frac) + points[hi] * frac)
    return out


SHAPES: dict[str, list[float]] = {k: _interp(v, SAMPLES) for k, v in CONTROL.items()}

# Not one of the six: too few beats or too little movement to name a shape, so there is no
# reference curve to overlay and the UI must say that rather than draw nothing.
FLAT = "Steady"


def _pearson(a: list[float], b: list[float]) -> float:
    n = len(a)
    ma = sum(a) / n
    mb = sum(b) / n
    num = sum((a[i] - ma) * (b[i] - mb) for i in range(n))
    da = math.sqrt(sum((a[i] - ma) ** 2 for i in range(n)))
    db = math.sqrt(sum((b[i] - mb) ** 2 for i in range(n)))
    if da == 0 or db == 0:
        return 0.0
    return num / (da * db)


def classify(valences: list[float]) -> tuple[str, float]:
    if len(valences) < 3 or max(valences) - min(valences) < 0.15:
        return FLAT, 0.0
    resampled = _interp(valences, SAMPLES)
    scored = [(name, _pearson(resampled, shape)) for name, shape in SHAPES.items()]
    name, corr = max(scored, key=lambda kv: kv[1])
    return name, round(max(corr, 0.0), 2)


def consistency(valences: list[float], band: float = 0.15, samples: int = 20) -> dict:
    """How stably the arc label holds under small valence perturbation. Deterministic, no RNG."""
    base, fit = classify(valences)
    if len(valences) < 3 or samples <= 0:
        return {"arc": base, "fit": fit, "stability": 1.0, "samples": 0, "band": band}
    agree = 0
    for k in range(samples):
        pert = [
            max(-1.0, min(1.0, v + band * math.sin(1.7 * k + 2.3 * i)))
            for i, v in enumerate(valences)
        ]
        if classify(pert)[0] == base:
            agree += 1
    return {"arc": base, "fit": fit, "stability": round(agree / samples, 2), "samples": samples, "band": band}
