"""#47: the interface the assistant uses to talk to a language model.

Answerers depend only on `ChatModel`, so changing provider is a settings change
(LLM_PROVIDER), not a code change in the answerers.
"""

from typing import Any, Protocol


class ModelUnavailable(Exception):
    """The model gave no usable reply: rate limited, down, too slow or an unexpected response.

    The message is a short reason such as "rate_limited" or "timeout", never the prompt or the
    reply, because either may hold a student's personal details.
    """


class ChatModel(Protocol):
    async def chat(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        """One reply to `prompt`, as JSON text that should match `schema`."""
        ...
