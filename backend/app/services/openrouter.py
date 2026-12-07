"""#47: a `ChatModel` that calls OpenRouter's chat completions API (OpenAI-compatible).

Docs: https://openrouter.ai/docs/api-reference/chat-completion. Free models (names ending in
":free") are rate limited, so a 429 is an expected answer here, not a bug.
"""

import logging
import time
from typing import Any

import httpx

from app.services.llm import ModelUnavailable

logger = logging.getLogger(__name__)

# A short JSON answer is under 100 tokens, but reasoning models count their hidden thinking
# against this cap too: with 300, nemotron-3.5-super-vl:free spent it all thinking and sent an
# empty answer (#47). The cap still stops a rambling reply from using up the timeout.
MAX_REPLY_TOKENS = 1500
MS_PER_SECOND = 1000
# One retry on a 5xx: the provider behind OpenRouter often recovers on the next request.
ATTEMPTS = 2


class OpenRouterClient:
    def __init__(
        self,
        base_url: str,
        api_key: str,
        model: str,
        timeout_seconds: float,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._url = f"{base_url.rstrip('/')}/chat/completions"
        self._api_key = api_key
        self._model = model
        self._timeout = timeout_seconds
        # Tests pass an httpx.MockTransport, so they never reach the network.
        self._transport = transport

    async def chat(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        body = {
            "model": self._model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": prompt},
            ],
            # Models that support structured outputs keep to the schema; others ignore it and
            # follow the JSON instructions in the system prompt.
            "response_format": {
                "type": "json_schema",
                "json_schema": {"name": "reply", "strict": True, "schema": schema},
            },
            # Same question, same answer: no creative wording for factual help.
            "temperature": 0,
            "max_tokens": MAX_REPLY_TOKENS,
            # Restating checklist facts needs little thinking: low effort keeps reasoning models
            # fast, and we never read the reasoning, so don't send it back. Models that don't
            # reason ignore this.
            "reasoning": {"effort": "low", "exclude": True},
        }
        headers = {"Authorization": f"Bearer {self._api_key}"}
        async with httpx.AsyncClient(timeout=self._timeout, transport=self._transport) as http:
            for attempt in range(1, ATTEMPTS + 1):
                response = await self._post(http, body, headers)
                if response.status_code < httpx.codes.INTERNAL_SERVER_ERROR or attempt == ATTEMPTS:
                    break
        return _content(response)

    async def _post(
        self, http: httpx.AsyncClient, body: dict[str, Any], headers: dict[str, str]
    ) -> httpx.Response:
        started = time.monotonic()
        try:
            response = await http.post(self._url, json=body, headers=headers)
        except httpx.TimeoutException as error:
            logger.warning("OpenRouter timed out after %.0f ms", _ms_since(started))
            raise ModelUnavailable("timeout") from error
        except httpx.HTTPError as error:
            logger.warning("OpenRouter unreachable (%s)", type(error).__name__)
            raise ModelUnavailable("unreachable") from error
        # Only the status and the time: never the key, the prompt or the reply.
        logger.info("OpenRouter replied %s in %.0f ms", response.status_code, _ms_since(started))
        return response


def _content(response: httpx.Response) -> str:
    if response.status_code == httpx.codes.TOO_MANY_REQUESTS:
        raise ModelUnavailable("rate_limited")
    if response.status_code != httpx.codes.OK:
        raise ModelUnavailable(f"http_{response.status_code}")
    try:
        content = response.json()["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError, ValueError) as error:
        # e.g. a 200 that carries {"error": ...} when the upstream provider failed mid-request.
        raise ModelUnavailable("unexpected_response") from error
    if not isinstance(content, str):
        raise ModelUnavailable("unexpected_response")
    return content


def _ms_since(started: float) -> float:
    return (time.monotonic() - started) * MS_PER_SECOND
