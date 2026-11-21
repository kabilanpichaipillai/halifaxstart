"""#47: the OpenRouter chat client. No network: every test answers through httpx.MockTransport."""

import json
import logging

import httpx
import pytest

from app.services.llm import ModelUnavailable
from app.services.openrouter import MAX_REPLY_TOKENS, OpenRouterClient

API_KEY = "sk-or-test-key"
MODEL = "some-model:free"
SCHEMA = {"type": "object"}
PROMPT = "Student's question: how do I get my bus pass?"


def completion(content: str) -> httpx.Response:
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})


class Server:
    """Plays back `responses` in order (an exception is raised instead of answering) and records
    every request."""

    def __init__(self, *responses: httpx.Response | Exception) -> None:
        self.responses = list(responses)
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response


def client_for(server: Server) -> OpenRouterClient:
    return OpenRouterClient(
        base_url="https://openrouter.test/api/v1/",
        api_key=API_KEY,
        model=MODEL,
        timeout_seconds=20,
        transport=httpx.MockTransport(server),
    )


async def ask(server: Server) -> str:
    return await client_for(server).chat("be brief", PROMPT, SCHEMA)


async def test_a_normal_answer_is_the_reply_text() -> None:
    server = Server(completion('{"kind": "no_info"}'))

    assert await ask(server) == '{"kind": "no_info"}'


async def test_it_posts_to_chat_completions_with_the_key_and_model() -> None:
    server = Server(completion("{}"))

    await ask(server)

    (request,) = server.requests
    assert request.method == "POST"
    assert str(request.url) == "https://openrouter.test/api/v1/chat/completions"
    assert request.headers["Authorization"] == f"Bearer {API_KEY}"
    body = json.loads(request.content)
    assert body["model"] == MODEL
    assert body["messages"] == [
        {"role": "system", "content": "be brief"},
        {"role": "user", "content": PROMPT},
    ]
    assert body["response_format"]["json_schema"]["schema"] == SCHEMA
    assert body["max_tokens"] == MAX_REPLY_TOKENS
    # Reasoning models otherwise spend the whole cap thinking and send no answer.
    assert body["reasoning"] == {"effort": "low", "exclude": True}


async def test_a_rate_limit_is_not_retried_and_says_so() -> None:
    server = Server(httpx.Response(429, json={"error": {"message": "Rate limit exceeded"}}))

    with pytest.raises(ModelUnavailable, match="rate_limited"):
        await ask(server)

    assert len(server.requests) == 1


async def test_a_server_error_is_retried_once() -> None:
    server = Server(httpx.Response(500), completion("{}"))

    assert await ask(server) == "{}"
    assert len(server.requests) == 2


async def test_two_server_errors_in_a_row_give_up() -> None:
    server = Server(httpx.Response(502), httpx.Response(503))

    with pytest.raises(ModelUnavailable, match="http_503"):
        await ask(server)

    assert len(server.requests) == 2


async def test_a_timeout_is_a_clean_error() -> None:
    server = Server(httpx.ReadTimeout("too slow"))

    with pytest.raises(ModelUnavailable, match="timeout"):
        await ask(server)


@pytest.mark.parametrize(
    "response",
    [
        httpx.ConnectError("connection refused"),
        httpx.Response(401, json={"error": {"message": "No auth credentials found"}}),
        httpx.Response(200, json={"error": {"message": "Provider returned error"}}),
        httpx.Response(200, json={"choices": []}),
        httpx.Response(200, text="<html>not json</html>"),
        # A reasoning model that hit the token cap before writing its answer.
        httpx.Response(
            200, json={"choices": [{"finish_reason": "length", "message": {"content": None}}]}
        ),
    ],
    ids=["unreachable", "bad-key", "error-body", "no-choices", "not-json", "cut-off"],
)
async def test_any_other_failure_is_a_clean_error(response: httpx.Response | Exception) -> None:
    with pytest.raises(ModelUnavailable):
        await ask(Server(response))


async def test_logs_hold_the_status_and_time_but_never_the_key_or_prompt(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.DEBUG)

    await ask(Server(httpx.Response(500), completion("{}")))

    assert "replied 500" in caplog.text
    assert "replied 200" in caplog.text
    assert " ms" in caplog.text
    assert API_KEY not in caplog.text
    assert "bus pass" not in caplog.text
