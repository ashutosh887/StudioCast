"""The Producer planning the run before it happens, rather than only ruling on it afterwards.

It chooses among fixed routines and cannot invent one. Anything it names that is not in ROUTINES is
dropped, so a hallucinated step can never reach execution: the plan selects, the pipeline still runs.
"""

from __future__ import annotations

import logging

import llm
from config import get_settings
from schemas import ProducerPlan

logger = logging.getLogger("studiocast.orchestrator")

ROUTINES = {
    "story_analysis": "read the chapter for beats, cliffhanger, confusion and arc",
    "audience_panel": "react as a panel of listener personas, expensive, worth it when the chapter is divisive",
    "casting": "cast a distinct voice per character and lock it to the project",
    "performance_direction": "direct an emotion and a delivery note per line",
    "sfx_spotting": "spot the music bed and the effect cues",
    "transcript_audit": "diff the render against the script for words and proper nouns",
    "emotion_audit": "hear every line on two independent paths",
    "pacing_audit": "measure words per minute off the timeline",
    "voice_audit": "check each character kept one voice",
}

DEPTHS = ("skip", "light", "full")

INSTRUCTIONS = (
    "You are the Executive Producer planning a production run before it starts. You are given a chapter "
    "and a budget. Choose which routines to run, in what order, and at what depth, and say why for each. "
    "Dialogue-heavy chapters deserve full casting and emotion work. A chapter with no music cue does not "
    "need music analysis. You may only choose from the routines you are given, and you may not invent one. "
    "Never claim a retention or churn number. Never use em dashes or en dashes."
)


def enabled() -> bool:
    return get_settings().producer_orchestrator and llm.available()


def _catalogue() -> str:
    return "; ".join(f"{name} = {what}" for name, what in ROUTINES.items())


def _sanitise(plan: ProducerPlan) -> ProducerPlan:
    """A plan may only ever select. Anything outside the fixed set is dropped rather than executed."""
    seen: set[str] = set()
    kept = []
    for step in plan.steps:
        if step.routine in ROUTINES and step.routine not in seen and step.depth in DEPTHS:
            seen.add(step.routine)
            kept.append(step)
        else:
            logger.warning("dropping planned step the pipeline cannot run: %r", step.routine)
    plan.steps = kept
    return plan


async def plan(text: str, budget: str = "standard") -> ProducerPlan | None:
    if not enabled():
        return None
    try:
        parsed = await llm.complete_structured(
            instructions=f"{INSTRUCTIONS} Routines available: {_catalogue()}. Budget: {budget}.",
            input_text=text,
            schema=ProducerPlan,
        )
        return _sanitise(parsed)
    except Exception:
        logger.exception("the Producer could not plan the run; the linear pipeline stands")
        return None


def runs(plan: ProducerPlan | None, routine: str) -> bool:
    """With no plan every routine runs, which is exactly the linear pipeline this sits on top of."""
    if plan is None:
        return True
    step = next((s for s in plan.steps if s.routine == routine), None)
    return step is None or step.depth != "skip"
