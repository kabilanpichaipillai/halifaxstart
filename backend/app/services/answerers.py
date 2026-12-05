"""#47: where Ask answers come from (F5.2), chosen by LLM_PROVIDER.

- `openrouter`: a language model (a free OpenRouter model by default) writes the answer from
  every verified item the student can see, so it matches the question by meaning, not only by
  shared words (#45). It must cite the items it used, or the student gets the fallback.
  If the model can't give a usable answer (rate limited, down, too slow, a reply we can't read),
  the student gets a 503 with a friendly message and the Ask page offers Retry. Nothing is saved
  for that question.
- `keyword` (default): fixed answers to the starter questions, otherwise the best-matching
  checklist item quoted as it is. Needs no model, so CI and the demo always work.
- `canned`: only the starter answers (the #169/#170 stand-in).

Every answerer cites only tasks on the student's checklist and active places, and never adds
outside links (CLAUDE.md §7 Assistant).
"""

import asyncio
import logging
import re
from typing import Literal

from pydantic import BaseModel, ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.models import User
from app.services.assistant import (
    FALLBACK_ANSWER,
    Answer,
    Answerer,
    AssistantUnavailable,
)
from app.services.canned_answers import CannedAnswerer
from app.services.guardrails import ADVICE_ANSWER, remove_links
from app.services.knowledge import KnowledgeItem, best_sentences, load_knowledge, rank
from app.services.llm import ChatModel, ModelUnavailable
from app.services.openrouter import OpenRouterClient

logger = logging.getLogger(__name__)

# Models without structured outputs often wrap the JSON in ```json fences or a sentence.
_JSON_OBJECT = re.compile(r"\{.*\}", re.DOTALL)

# Tried against a small open model (#47): without the "do not add" sentence it invented websites
# and documents that aren't in the verified text.
SYSTEM_PROMPT = """You help new students in Halifax with their onboarding checklist.
Use ONLY facts that are written in the verified information in the user's message. Do not add
steps, offices, websites, documents, prices or times that are not written there, even if you
think they are true.
Reply with JSON:
- kind "answered": the information answers the question. "answer" is 1 or 2 short sentences that
  restate those facts. "sources" lists the [ids] of the items you used, e.g. "task:12".
- kind "no_info": the information does not say what the student asked. Leave "answer" empty.
- kind "advice": the question asks for immigration, tax or legal advice about the student's own
  case (for example an appeal, a refusal or what they are allowed to do).
Never include links, web addresses or email addresses in "answer".
Reply with the JSON object only, no other text."""

REPLY_SCHEMA = {
    "type": "object",
    "properties": {
        "kind": {"type": "string", "enum": ["answered", "no_info", "advice"]},
        "answer": {"type": "string"},
        "sources": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["kind", "answer", "sources"],
}


class _Reply(BaseModel):
    kind: Literal["answered", "no_info", "advice"]
    answer: str
    sources: list[str] = []


def _key(item: KnowledgeItem) -> str:
    return f"{item.source.type}:{item.source.id}"


class KeywordAnswerer:
    """Quotes the best-matching checklist item (only the sentences the question is about, so the
    answer stays brief) and cites every close match."""

    async def answer(self, db: AsyncSession, user: User, question: str) -> Answer:
        matches = rank(await load_knowledge(db, user), question)
        if not matches:
            return Answer(FALLBACK_ANSWER)
        best = matches[0]
        quote = best_sentences(best.text, question)
        text = f"Here's what your checklist says about {best.source.label}: {quote}"
        return Answer(text.strip(), [item.source for item in matches])


class ModelAnswerer:
    """Answers with a language model, from the verified items the student can see.

    A model slower than `budget_seconds` gets `backup`'s answer instead (#190: about 6 s per
    answer); any other failure means try again (503).
    """

    def __init__(
        self,
        model: ChatModel,
        backup: Answerer | None = None,
        budget_seconds: float | None = None,
    ) -> None:
        self._model = model
        self._backup = backup
        self._budget = budget_seconds

    async def answer(self, db: AsyncSession, user: User, question: str) -> Answer:
        items = await load_knowledge(db, user)
        if not items:
            # Nothing verified to ground an answer in, so a model answer would be a guess.
            return Answer(FALLBACK_ANSWER)
        matches = _best_first(items, question)
        try:
            reply = await self._reply(question, matches)
        except (TimeoutError, ModelUnavailable, ValidationError) as error:
            reason = _reason(error)
            # Never the question or the reply: either may hold personal details.
            logger.warning("Model gave no usable answer (%s)", reason)
            if reason == "timeout" and self._backup is not None:
                return await self._backup.answer(db, user, question)
            raise AssistantUnavailable(reason) from error
        answer = _to_answer(reply, matches)
        if answer is None:
            logger.warning("Model gave no usable answer (empty_answer)")
            raise AssistantUnavailable("empty_answer")
        return answer

    async def _reply(self, question: str, matches: list[KnowledgeItem]) -> _Reply:
        chat = self._model.chat(SYSTEM_PROMPT, _prompt(question, matches), REPLY_SCHEMA)
        return _parse(await asyncio.wait_for(chat, self._budget))


def _reason(error: Exception) -> str:
    """A short reason for the log. ModelUnavailable carries one (e.g. rate_limited)."""
    if isinstance(error, TimeoutError):
        return "timeout"
    return str(error) if isinstance(error, ModelUnavailable) else "unreadable_reply"


def _parse(raw: str) -> _Reply:
    found = _JSON_OBJECT.search(raw)
    return _Reply.model_validate_json(found.group(0) if found else raw)


def _to_answer(reply: _Reply, matches: list[KnowledgeItem]) -> Answer | None:
    """None when the model said it answered but left nothing usable."""
    if reply.kind == "no_info":
        return Answer(FALLBACK_ANSWER)
    if reply.kind == "advice":
        return Answer(ADVICE_ANSWER)
    text = remove_links(reply.answer)
    if not text:
        return None
    given = {_key(item): item.source for item in matches}
    # Only ids we sent count: a made-up or mistyped id never becomes a chip.
    cited = list(dict.fromkeys(key for key in reply.sources if key in given))
    if not cited:
        # An answer based on none of the verified items is a guess (#45).
        return Answer(FALLBACK_ANSWER)
    return Answer(text, [given[key] for key in cited])


def _best_first(items: list[KnowledgeItem], question: str) -> list[KnowledgeItem]:
    """Every item, keyword matches first (#45)."""
    # The model reads them all, so a question sharing no words with its task still gets answered.
    matches = rank(items, question)
    return matches + [item for item in items if item not in matches]


def _prompt(question: str, matches: list[KnowledgeItem]) -> str:
    items = "\n\n".join(f"[{_key(item)}] {item.source.label}\n{item.text}" for item in matches)
    return f"Verified information:\n\n{items}\n\nStudent's question: {question}"


def build_answerer(settings: Settings) -> Answerer:
    keyword = CannedAnswerer(otherwise=KeywordAnswerer())
    if settings.llm_provider == "canned":
        return CannedAnswerer()
    if settings.llm_provider == "openrouter":
        if not settings.openrouter_configured:
            # Keeps a fresh checkout working: the teammate sees keyword answers, not errors.
            logger.warning("LLM_PROVIDER=openrouter needs OPENROUTER_API_KEY and ASSISTANT_MODEL")
            return keyword
        client = OpenRouterClient(
            base_url=settings.openrouter_base_url,
            api_key=settings.openrouter_api_key.get_secret_value(),
            model=settings.assistant_model.strip(),
            timeout_seconds=settings.assistant_timeout_seconds,
        )
        # Starter questions keep their fixed answers: the model only sees checklist text, which
        # may not cover them (e.g. Service Canada is a place, not a task), and it saves quota.
        budget = settings.assistant_timeout_seconds
        model = ModelAnswerer(client, backup=KeywordAnswerer(), budget_seconds=budget)
        return CannedAnswerer(otherwise=model)
    return keyword
