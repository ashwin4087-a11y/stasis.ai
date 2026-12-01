"""Asynchronous local inference through the Ollama generate API."""

from dataclasses import dataclass

import httpx

from app.core.config import Settings, settings


class OllamaError(Exception):
    """Base class for failures while generating with Ollama."""


class OllamaUnavailableError(OllamaError):
    """Ollama could not be reached."""


class OllamaTimeoutError(OllamaUnavailableError):
    """Ollama did not respond before the configured timeout."""


class OllamaProviderError(OllamaError):
    """Ollama returned an unsuccessful HTTP status."""


class OllamaResponseError(OllamaError):
    """Ollama returned a response that does not match the expected format."""


@dataclass(frozen=True)
class LLMGeneration:
    model: str
    response: str


class OllamaLLMService:
    def __init__(
        self,
        config: Settings = settings,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._config = config
        self._transport = transport

    async def generate(
        self,
        prompt: str,
        *,
        system_instruction: str | None = None,
        output_format: str | dict[str, object] | None = None,
    ) -> LLMGeneration:
        url = f"{self._config.OLLAMA_BASE_URL.rstrip('/')}/api/generate"
        request_body: dict[str, object] = {
            "model": self._config.OLLAMA_MODEL,
            "prompt": prompt,
            "stream": False,
        }
        if system_instruction is not None:
            request_body["system"] = system_instruction
        if output_format is not None:
            request_body["format"] = output_format

        try:
            async with httpx.AsyncClient(
                timeout=self._config.OLLAMA_TIMEOUT_SECONDS,
                transport=self._transport,
            ) as client:
                response = await client.post(url, json=request_body)
        except httpx.TimeoutException as exc:
            raise OllamaTimeoutError("Ollama inference timed out.") from exc
        except httpx.RequestError as exc:
            raise OllamaUnavailableError("Ollama service is unavailable.") from exc

        try:
            response.raise_for_status()
        except httpx.HTTPStatusError as exc:
            raise OllamaProviderError(
                "Ollama returned an unsuccessful status."
            ) from exc

        try:
            payload = response.json()
        except ValueError as exc:
            raise OllamaResponseError(
                "Ollama returned an invalid response."
            ) from exc

        generated_text = payload.get("response") if isinstance(payload, dict) else None
        if not isinstance(generated_text, str) or not generated_text.strip():
            raise OllamaResponseError("Ollama returned an invalid response.")

        return LLMGeneration(
            model=self._config.OLLAMA_MODEL,
            response=generated_text,
        )
