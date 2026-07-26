"""Shadow Reader as a panel rather than one voice. Personas react in parallel and are allowed to disagree.

The aggregate is a directional signal about where a chapter divides an audience. It is never a
prediction of what any real listener will do, and no number here is calibrated against behaviour.
"""

from __future__ import annotations

import asyncio
import logging

import llm
from config import get_settings
from schemas import AudiencePanel, PersonaReaction

logger = logging.getLogger("studiocast.audience")

PERSONAS = [
    {
        "id": "serial",
        "label": "The impatient serial listener",
        "rubric": (
            "You listen three episodes deep at 1.5x on a commute. You care only about whether the next "
            "thing happens fast enough. Boredom is your only real complaint, and you skip rather than quit."
        ),
    },
    {
        "id": "plot",
        "label": "The plot-hole hunter",
        "rubric": (
            "You track cause and effect obsessively. You care whether every turn is earned by something "
            "established earlier, and an unexplained coincidence annoys you more than a slow scene."
        ),
    },
    {
        "id": "romance",
        "label": "The romance reader",
        "rubric": (
            "You are here for people, not puzzles. You care about what characters feel, what goes unsaid "
            "between them, and whether the relationships move. Plot mechanics bore you."
        ),
    },
    {
        "id": "bharat",
        "label": "The Bharat listener",
        "rubric": (
            "You listen in Hindi-first, often to English source material. You care whether the situation "
            "reads without cultural footnotes, whether names and idioms survive, and whether the emotional "
            "beat lands without the wordplay."
        ),
    },
    {
        "id": "purist",
        "label": "The genre purist",
        "rubric": (
            "You have read the canon. You care whether this respects the conventions of its genre and "
            "whether the detective, the threat and the reveal behave the way the form demands."
        ),
    },
]


def enabled() -> bool:
    return get_settings().audience_panel and llm.available()


def _instructions(persona: dict) -> str:
    return (
        f"You are one listener on a reactions panel: {persona['label']}. {persona['rubric']} "
        "React to this chapter in that character and no other. Report your engagement as a band, the "
        "points where you were confused, and one sentence in your own voice. Never predict what other "
        "listeners will do, never state a percentage, and never use em dashes or en dashes."
    )


async def _react(persona: dict, text: str) -> PersonaReaction | None:
    try:
        parsed = await llm.complete_structured(
            instructions=_instructions(persona),
            input_text=text,
            schema=PersonaReaction,
            model=get_settings().openai_model_cheap,
        )
        parsed.persona = persona["label"]
        return parsed
    except Exception:
        logger.exception("persona %s did not answer", persona["id"])
        return None


def _disagreement(reactions: list[PersonaReaction]) -> str | None:
    """Where the panel splits is the finding. Agreement tells a writer nothing they did not know."""
    bands = {r.engagement for r in reactions}
    if len(bands) < 2:
        return None
    highest = [r.persona for r in reactions if r.engagement == "high"]
    lowest = [r.persona for r in reactions if r.engagement == "low"]
    if highest and lowest:
        return f"{', '.join(highest)} stayed with it while {', '.join(lowest)} did not. That split is the note."
    return f"The panel did not settle: engagement ranged across {', '.join(sorted(bands))}."


async def panel(text: str) -> AudiencePanel | None:
    """Every persona reacts concurrently. A persona that fails is dropped rather than guessed at."""
    if not enabled():
        return None
    results = await asyncio.gather(*(_react(p, text) for p in PERSONAS))
    reactions = [r for r in results if r is not None]
    if not reactions:
        return None
    return AudiencePanel(
        reactions=reactions,
        disagreement=_disagreement(reactions),
        note="A directional read of where this chapter divides an audience, not a prediction of listener behaviour.",
    )
