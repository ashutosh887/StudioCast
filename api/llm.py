from functools import lru_cache
from typing import TypeVar

from pydantic import BaseModel

from config import get_settings

T = TypeVar("T", bound=BaseModel)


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

    return AsyncOpenAI(api_key=get_settings().openai_api_key)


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
    )

    parsed = getattr(response, "output_parsed", None)
    if parsed is None:
        raise LLMRefusal(_refusal_text(response) or "model returned no parseable output")
    return parsed
