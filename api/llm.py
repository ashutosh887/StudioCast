"""Structured-output calls to the Director model.

Every request is bounded. The SDK default is a 600 second read with two retries, which on the cached
demo path meant the Producer could stall beat 3 for minutes on venue wifi that accepts a connection
and then goes quiet: the stage would spin with no error to show. A blocked DNS lookup fails instantly
and hides the problem, so the ceiling is set here rather than relied upon. `PRODUCER_TIMEOUT_S` is
shorter because that call sits on the demo path and its caller already has an offline policy to fall
back to.
"""

from functools import lru_cache
from typing import TypeVar

from pydantic import BaseModel

from config import get_settings

T = TypeVar("T", bound=BaseModel)

REQUEST_TIMEOUT_S = 60.0
PRODUCER_TIMEOUT_S = 20.0
MAX_RETRIES = 1


class LLMUnavailable(RuntimeError):
    pass


class LLMRefusal(RuntimeError):
    pass


def available() -> bool:
    settings = get_settings()
    return bool(settings.openai_api_key) and not settings.demo_mode


@lru_cache
def _client():
    from openai import AsyncOpenAI

    return AsyncOpenAI(api_key=get_settings().openai_api_key, max_retries=MAX_RETRIES)


def _refusal_text(response) -> str | None:
    for item in getattr(response, "output", []) or []:
        for part in getattr(item, "content", []) or []:
            if getattr(part, "type", None) == "refusal":
                return getattr(part, "refusal", "refused")
    return None


async def complete_structured(
    *,
    instructions: str,
    input_text: str,
    schema: type[T],
    model: str | None = None,
    effort: str | None = None,
    timeout: float = REQUEST_TIMEOUT_S,
) -> T:
    if not available():
        raise LLMUnavailable("OPENAI_API_KEY unset or DEMO_MODE on")

    settings = get_settings()
    response = await _client().responses.parse(
        model=model or settings.openai_model,
        instructions=instructions,
        input=input_text,
        text_format=schema,
        reasoning={"effort": effort or settings.openai_reasoning_effort},
        timeout=timeout,
    )

    parsed = getattr(response, "output_parsed", None)
    if parsed is None:
        raise LLMRefusal(_refusal_text(response) or "model returned no parseable output")
    return parsed
