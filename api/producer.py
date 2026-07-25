"""The Producer — the release decision that sits above Stage 3.

Stage 3 applies a fixed rule: a line is flagged when both emotion paths disagree with the
direction, and any flag means hold. That rule cannot weigh a defect against what the beat is
worth. A flat delivery on the cliffhanger is a different problem from a flat delivery on
"he closed the door", and a rule that treats them alike either blocks releases it shouldn't or
ships lines it shouldn't.

So the Producer takes the same signals the rule saw — direction, the acoustic leg, the audio-LLM
leg, WER, pacing, loudness — plus the Shadow Reader's read on what each beat is carrying, and
returns a decision with its reasoning: publish, hold, or regenerate. When it lands somewhere the
mechanical rule wouldn't, it says so and says why. That disagreement is the point: it is where a
judgement is being made rather than a threshold matched.

Honesty, because this is the layer most tempting to overclaim:
  * The Producer reads MEASUREMENTS, never audio. The audio critics stay `ser` + gpt-audio.
  * `confidence` is self-reported, not calibrated. We say so wherever it is shown.
  * The decision never silently replaces the rule's verdict — both are returned, so a reviewer
    sees the rule said hold and the Producer said publish, and can disagree with either.
  * With no key it runs a deterministic policy over the same inputs, labelled `policy` rather
    than dressed up as a model.
"""

from __future__ import annotations

import logging

from schemas import ProducerVerdict

logger = logging.getLogger("studiocast.producer")

PRODUCER_INSTRUCTIONS = (
    "You are the Producer on a serialized audio drama. Stage 3 QC has measured the render and a "
    "fixed rule has proposed a verdict. Decide whether to publish, hold, or regenerate specific "
    "lines, weighing each flagged line against what that beat carries in the story. A defect on a "
    "cliffhanger or a major emotional turn is worth blocking a release for; a defect on a "
    "low-stakes transitional line usually is not. You may disagree with the rule. If you do, say "
    "plainly that you are overruling it and why. Reason only from the measurements given: you have "
    "not heard the audio. Do not claim your confidence is calibrated, and never claim a retention, "
    "churn or conversion number. Never use em dashes or en dashes in your prose."
)

HIGH_STAKES_TENSION = 0.6
CLIFFHANGER_TAIL_BEATS = 1


def beat_stakes(analysis: dict | None, line_index: int, line_count: int) -> tuple[str, str]:
    """What the beat carrying this line is worth, from the Shadow Reader's own output.

    Returns (stakes, why). Deterministic and derived, never guessed: tension comes from the
    analysed beats and the cliffhanger is whatever the report already identified.
    """
    if not analysis or not analysis.get("beats"):
        return "unknown", "no story analysis was available for this scene"

    beats = analysis["beats"]
    idx = min(len(beats) - 1, int(line_index / max(line_count, 1) * len(beats)))
    beat = beats[idx]
    cliff = analysis.get("cliffhanger") or {}
    in_cliff_zone = idx >= len(beats) - 1 - CLIFFHANGER_TAIL_BEATS

    if in_cliff_zone and cliff.get("present"):
        return "cliffhanger", f"this line sits in the cliffhanger the report rated {cliff.get('band', 'unrated')}"
    if beat.get("tension", 0.0) >= HIGH_STAKES_TENSION:
        return "high", f"beat {idx} carries tension {beat.get('tension')}"
    return "low", f"beat {idx} is a transitional beat (tension {beat.get('tension')})"


def _line_stakes(report: dict, analysis: dict | None) -> dict[str, tuple[str, str]]:
    checks = report.get("line_checks") or []
    order = {c["line_id"]: i for i, c in enumerate(checks)}
    return {
        c["line_id"]: beat_stakes(analysis, order[c["line_id"]], len(checks))
        for c in checks
    }


def _evidence(report: dict, analysis: dict | None) -> dict:
    """Everything the Producer is allowed to reason from, and nothing else."""
    stakes = _line_stakes(report, analysis)
    flagged = set(report["summary"]["flagged_line_ids"])
    return {
        "rule_verdict": report["summary"]["verdict"],
        "rule_reasons": report["summary"]["reasons"],
        "lufs": report.get("lufs"),
        "flagged_lines": [
            {
                "line_id": c["line_id"],
                "directed_emotion": c["directed_emotion"],
                "acoustic_reading": c["ser_emotion"],
                "acoustic_basis": c.get("ser_basis"),
                "audio_llm_reading": c["audiollm_emotion"],
                "audio_llm_basis": c.get("audiollm_basis"),
                "arousal": c.get("arousal"),
                "wer": c["wer"],
                "wpm": c["wpm"],
                "beat_stakes": stakes.get(c["line_id"], ("unknown", ""))[0],
                "stakes_rationale": stakes.get(c["line_id"], ("", ""))[1],
            }
            for c in (report.get("line_checks") or [])
            if c["line_id"] in flagged
        ],
        "clean_line_count": len(report.get("line_checks") or []) - len(flagged),
    }


def _policy(evidence: dict) -> ProducerVerdict:
    """Deterministic fallback with the same judgement the prompt asks for.

    Regenerate what matters, release what does not, and be explicit when that departs from the
    rule. This runs with no key, so the offline demo shows a real decision rather than a stub.
    """
    flagged = evidence["flagged_lines"]
    if not flagged:
        if evidence["lufs"] is None:
            return ProducerVerdict(
                decision="hold",
                confidence="high",
                reasoning=(
                    "Nothing was measured. There is no render to listen back to, so an empty flag "
                    "list is an absence of evidence, not a clean check."
                ),
                overruled_rule=False,
                regenerate_line_ids=[],
                source="policy",
            )
        return ProducerVerdict(
            decision="publish",
            confidence="high",
            reasoning=(
                f"No line was flagged and loudness is {evidence['lufs']} LUFS. "
                "Nothing here justifies holding the release."
            ),
            overruled_rule=False,
            regenerate_line_ids=[],
            source="policy",
        )

    worth_blocking = [f for f in flagged if f["beat_stakes"] in ("cliffhanger", "high", "unknown")]
    low_stakes = [f for f in flagged if f not in worth_blocking]

    if worth_blocking:
        lead = worth_blocking[0]
        detail = (
            f"Line {lead['line_id']} was directed {lead['directed_emotion']} and both paths read "
            f"{lead['acoustic_reading']}"
        )
        if lead.get("arousal") is not None:
            detail += f" (arousal {lead['arousal']})"
        reasoning = (
            f"{detail}. {lead['stakes_rationale'].capitalize()}, so this one is worth a re-render "
            f"before release rather than shipping it flat."
        )
        if low_stakes:
            ids = ", ".join(f["line_id"] for f in low_stakes)
            reasoning += (
                f" Leaving {ids} as is: flagged, but on transitional beats where the defect costs "
                "less than another render pass."
            )
        return ProducerVerdict(
            decision="regenerate",
            confidence="medium",
            reasoning=reasoning,
            overruled_rule=False,
            regenerate_line_ids=[f["line_id"] for f in worth_blocking],
            source="policy",
        )

    ids = ", ".join(f["line_id"] for f in low_stakes)
    return ProducerVerdict(
        decision="publish",
        confidence="medium",
        reasoning=(
            f"The rule says hold because {ids} disagreed with the direction, and I am overruling it. "
            f"{low_stakes[0]['stakes_rationale'].capitalize()}, so a flat reading there costs less than "
            f"delaying the episode, and {evidence['clean_line_count']} lines are clean. "
            "Flagged for a reviewer rather than blocking release."
        ),
        overruled_rule=True,
        regenerate_line_ids=[],
        source="policy",
    )


async def decide(report: dict, analysis: dict | None) -> ProducerVerdict:
    """Produce the release decision. Falls back to the policy on any live failure.

    An unmeasured render is decided by the policy alone: asking a model to weigh evidence that does
    not exist invites it to narrate a measurement, which is the one thing this layer must never do.
    """
    evidence = _evidence(report, analysis)
    if evidence["lufs"] is None and not report.get("line_checks"):
        return _policy(evidence)
    if llm_available():
        try:
            verdict = await _live(evidence)
            if verdict:
                return verdict
        except Exception:
            logger.exception("live producer failed; using the deterministic policy")
    return _policy(evidence)


def llm_available() -> bool:
    import llm

    return llm.available()


async def _live(evidence: dict) -> ProducerVerdict | None:
    import json

    import llm

    verdict = await llm.complete_structured(
        instructions=PRODUCER_INSTRUCTIONS,
        input_text=json.dumps(evidence, indent=2),
        schema=ProducerVerdict,
        timeout=llm.PRODUCER_TIMEOUT_S,
    )
    if verdict is None:
        return None
    known = {c["line_id"] for c in evidence["flagged_lines"]}
    verdict.regenerate_line_ids = [lid for lid in verdict.regenerate_line_ids if lid in known]
    verdict.source = "live"
    return verdict
