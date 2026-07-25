"""Deterministic acoustic arousal proxy — the offline leg of the Stage-3 dual path.

The acoustic leg normally runs a local SER model; without those weights it fell back to the
same text classifier as the audio-LLM leg, collapsing two independent paths into one. This
reads loudness, energy dynamic range and F0 variability straight from the rendered PCM with
stdlib only — no weights, no network — so the leg stays acoustic offline.

It claims an arousal BAND and nothing finer, because valence is not acoustically reliable.
Precision-first: only a high-arousal direction delivered flat disagrees; band-consistent takes
agree, and an over-energetic quiet line is reported in `features` rather than named as an
emotion. Thresholds are calibrated on our own renders, not on a labelled human corpus.
"""

from __future__ import annotations

import math
import wave
from array import array
from io import BytesIO
from statistics import mean, pstdev

FRAME_S = 0.025
HOP_S = 0.010
F0_MIN, F0_MAX = 70.0, 400.0

RANGE_DB_REF = 18.0
F0_CV_REF = 0.18
LOUD_DB_FLOOR = -34.0
LOUD_DB_CEIL = -12.0

AROUSAL_THRESHOLD = 0.42

HIGH_AROUSAL = {"angry", "fear", "surprise", "happy"}


def expected_band(emotion: str) -> str:
    return "high" if emotion in HIGH_AROUSAL else "low"


def _samples(wav_bytes: bytes) -> tuple[list[float], int]:
    """Mono float samples in -1..1, plus the sample rate. Accepts 8/16/32-bit PCM."""
    with wave.open(BytesIO(wav_bytes), "rb") as w:
        sr, width, channels = w.getframerate(), w.getsampwidth(), w.getnchannels()
        raw = w.readframes(w.getnframes())
    if width == 1:
        data = [(b - 128) / 128.0 for b in raw]
    else:
        code = {2: "h", 4: "i"}.get(width)
        if code is None:
            raise ValueError(f"unsupported sample width {width}")
        buf = array(code)
        buf.frombytes(raw[: len(raw) - (len(raw) % width)])
        scale = float(1 << (8 * width - 1))
        data = [v / scale for v in buf]
    if channels > 1:
        data = [mean(data[i : i + channels]) for i in range(0, len(data) - channels + 1, channels)]
    return data, sr


def _dbfs(rms: float) -> float:
    return 20.0 * math.log10(rms) if rms > 1e-9 else -120.0


def _f0(frame: list[float], sr: int) -> float | None:
    """Autocorrelation pitch estimate over the speech F0 range; None if unvoiced."""
    lag_min, lag_max = int(sr / F0_MAX), min(int(sr / F0_MIN), len(frame) - 1)
    if lag_max <= lag_min:
        return None
    energy = sum(s * s for s in frame)
    if energy <= 1e-9:
        return None
    best_lag, best = 0, 0.0
    for lag in range(lag_min, lag_max + 1):
        acc = sum(frame[i] * frame[i + lag] for i in range(len(frame) - lag))
        if acc > best:
            best, best_lag = acc, lag
    if not best_lag or best / energy < 0.3:
        return None
    return sr / best_lag


def features(wav_bytes: bytes) -> dict:
    """Frame-wise prosodic features + a 0..1 arousal score. Pure, deterministic."""
    data, sr = _samples(wav_bytes)
    win, hop = max(1, int(FRAME_S * sr)), max(1, int(HOP_S * sr))
    frames = [data[i : i + win] for i in range(0, max(1, len(data) - win + 1), hop)]
    frames = [f for f in frames if len(f) == win]
    if not frames:
        return {"arousal": 0.0, "voiced_ratio": 0.0, "mean_db": -120.0, "range_db": 0.0, "f0_mean": None, "f0_cv": 0.0, "frames": 0}

    rms = [math.sqrt(sum(s * s for s in f) / len(f)) for f in frames]
    peak = max(rms)
    gate = max(peak * 0.15, 1e-4)
    voiced_idx = [i for i, r in enumerate(rms) if r >= gate]
    if not voiced_idx:
        return {"arousal": 0.0, "voiced_ratio": 0.0, "mean_db": _dbfs(peak), "range_db": 0.0, "f0_mean": None, "f0_cv": 0.0, "frames": len(frames)}

    voiced_db = sorted(_dbfs(rms[i]) for i in voiced_idx)
    p10 = voiced_db[int(0.10 * (len(voiced_db) - 1))]
    p90 = voiced_db[int(0.90 * (len(voiced_db) - 1))]
    mean_db = mean(voiced_db)
    range_db = p90 - p10

    step = max(1, len(voiced_idx) // 60)
    f0s = [f for f in (_f0(frames[i], sr) for i in voiced_idx[::step]) if f is not None]
    f0_mean = mean(f0s) if f0s else None
    f0_cv = (pstdev(f0s) / f0_mean) if (f0s and len(f0s) > 1 and f0_mean) else 0.0

    loud = (mean_db - LOUD_DB_FLOOR) / (LOUD_DB_CEIL - LOUD_DB_FLOOR)
    terms = (
        0.40 * min(1.0, max(0.0, range_db / RANGE_DB_REF)),
        0.40 * min(1.0, max(0.0, f0_cv / F0_CV_REF)),
        0.20 * min(1.0, max(0.0, loud)),
    )
    return {
        "arousal": round(sum(terms), 3),
        "voiced_ratio": round(len(voiced_idx) / len(frames), 3),
        "mean_db": round(mean_db, 1),
        "range_db": round(range_db, 1),
        "f0_mean": round(f0_mean, 1) if f0_mean else None,
        "f0_cv": round(f0_cv, 3),
        "frames": len(frames),
    }


def measured_band(feats: dict) -> str:
    return "high" if feats["arousal"] >= AROUSAL_THRESHOLD else "low"


def acoustic_leg(directed: str, wav_bytes: bytes) -> tuple[str, dict]:
    """Acoustic emotion label for the dual path, from prosody alone.

    Returns (label, features). See the module docstring for the precision-first rule:
    only a high-arousal direction delivered flat produces a disagreeing label.
    """
    feats = features(wav_bytes)
    feats["band"] = measured_band(feats)
    feats["expected_band"] = expected_band(directed)
    if feats["band"] == "low" and feats["expected_band"] == "high":
        return "neutral", feats
    return directed, feats
