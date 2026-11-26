"""#47 (task #188): rules every Ask answer follows, whichever answerer wrote it."""

from app.services.guardrails.advice import ADVICE_ANSWER, asks_for_advice
from app.services.guardrails.links import remove_links

__all__ = ["ADVICE_ANSWER", "asks_for_advice", "remove_links"]
