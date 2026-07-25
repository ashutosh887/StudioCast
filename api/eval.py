import json
import math
from pathlib import Path

import arcs
import emo

BASE = Path(__file__).resolve().parent
DATASET = BASE / "evals" / "dataset.json"

EMOTION_CLASSES = ["neutral", "happy", "sad", "angry", "fear", "surprise", "disgust"]
ARC_CLASSES = ["Rags to Riches", "Tragedy", "Man in a Hole", "Icarus", "Cinderella", "Oedipus", "Steady"]


def _load() -> dict:
    return json.loads(DATASET.read_text())


def _ranks(xs: list[float]) -> list[float]:
    order = sorted(range(len(xs)), key=lambda i: xs[i])
    ranks = [0.0] * len(xs)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and xs[order[j + 1]] == xs[order[i]]:
            j += 1
        avg = (i + j) / 2 + 1
        for k in range(i, j + 1):
            ranks[order[k]] = avg
        i = j + 1
    return ranks


def _pearson(a: list[float], b: list[float]) -> float:
    n = len(a)
    if n == 0:
        return 0.0
    ma, mb = sum(a) / n, sum(b) / n
    num = sum((a[i] - ma) * (b[i] - mb) for i in range(n))
    da = math.sqrt(sum((a[i] - ma) ** 2 for i in range(n)))
    db = math.sqrt(sum((b[i] - mb) ** 2 for i in range(n)))
    if da == 0 or db == 0:
        return 0.0
    return num / (da * db)


def spearman(a: list[float], b: list[float]) -> float:
    return _pearson(_ranks(a), _ranks(b))


def confusion(gold: list[str], pred: list[str], classes: list[str]) -> list[list[int]]:
    idx = {c: i for i, c in enumerate(classes)}
    m = [[0] * len(classes) for _ in classes]
    for g, p in zip(gold, pred):
        m[idx[g]][idx[p]] += 1
    return m


def cohen_kappa(gold: list[str], pred: list[str], classes: list[str]) -> float:
    n = len(gold)
    if n == 0:
        return 0.0
    m = confusion(gold, pred, classes)
    po = sum(m[i][i] for i in range(len(classes))) / n
    row = [sum(m[i]) for i in range(len(classes))]
    col = [sum(m[i][j] for i in range(len(classes))) for j in range(len(classes))]
    pe = sum((row[i] / n) * (col[i] / n) for i in range(len(classes)))
    return 0.0 if pe == 1 else (po - pe) / (1 - pe)


def _macro_f1(m: list[list[int]], rows: list[int] | None = None) -> float:
    f1s = []
    for i in rows if rows is not None else range(len(m)):
        tp = m[i][i]
        fp = sum(m[r][i] for r in range(len(m))) - tp
        fn = sum(m[i]) - tp
        if tp == 0:
            f1s.append(0.0)
            continue
        prec = tp / (tp + fp)
        rec = tp / (tp + fn)
        f1s.append(2 * prec * rec / (prec + rec) if prec + rec else 0.0)
    return sum(f1s) / len(f1s) if f1s else 0.0


def _report(gold: list[str], pred: list[str], classes: list[str]) -> dict:
    n = len(gold)
    m = confusion(gold, pred, classes)
    present = [c for c in classes if any(c == g for g in gold) or any(c == p for p in pred)]
    present_rows = [classes.index(c) for c in present]
    correct = sum(1 for g, p in zip(gold, pred) if g == p)
    return {
        "n": n,
        "accuracy": round(correct / n, 3) if n else 0.0,
        "cohen_kappa": round(cohen_kappa(gold, pred, classes), 3),
        "macro_f1": round(_macro_f1(m, present_rows), 3),
        "classes": present,
        "confusion": [[m[classes.index(r)][classes.index(c)] for c in present] for r in present],
    }


def run_eval() -> dict:
    data = _load()

    emo_items = data["emotions"]
    emo_gold = [x["gold_emotion"] for x in emo_items]
    emo_pred = [emo.classify(x["text"])[0] for x in emo_items]
    val_gold = [float(x["gold_valence"]) for x in emo_items]
    val_pred = [emo.classify(x["text"])[1] for x in emo_items]

    arc_items = data["arcs"]
    arc_gold = [x["gold_arc"] for x in arc_items]
    arc_pred = [arcs.classify([float(v) for v in x["valence"]])[0] for x in arc_items]

    emotion = _report(emo_gold, emo_pred, EMOTION_CLASSES)
    emotion["valence_spearman"] = round(spearman(val_pred, val_gold), 3)
    emotion["caveat"] = "Acted-vs-natural: labels are written affect, not recorded speech; SER on real audio is the event-day path."

    arc = _report(arc_gold, arc_pred, ARC_CLASSES)
    arc["caveat"] = "Classifier scored against human-assigned Reagan shapes; relative structure, never an absolute engagement claim."

    return {
        "dataset_version": data["version"],
        "note": data["note"],
        "emotion": emotion,
        "arc": arc,
    }
