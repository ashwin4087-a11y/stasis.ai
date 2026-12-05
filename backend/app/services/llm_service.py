"""Local inference and structured JSON generation through the Ollama generate API."""

from dataclasses import dataclass
import logging
import time
from typing import TypeVar

import httpx
from pydantic import BaseModel, ValidationError

from app.core.config import Settings, settings
from app.core.errors import BackendConfigurationError, ModelOutputError

logger = logging.getLogger(__name__)
ResponseModel = TypeVar("ResponseModel", bound=BaseModel)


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
        sync_transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._config = config
        self._transport = transport
        self._sync_transport = sync_transport

    def _validate_config(self) -> tuple[str, str]:
        base_url = self._config.OLLAMA_BASE_URL.strip().rstrip("/")
        if not base_url:
            raise BackendConfigurationError("OLLAMA_BASE_URL is not configured.")
        model = self._config.OLLAMA_MODEL.strip()
        if not model:
            raise BackendConfigurationError("OLLAMA_MODEL is not configured.")
        return f"{base_url}/api/generate", model

    def _build_request_body(
        self,
        model: str,
        prompt: str,
        *,
        system_instruction: str | None = None,
        output_format: str | dict[str, object] | None = None,
    ) -> dict[str, object]:
        request_body: dict[str, object] = {
            "model": model,
            "prompt": prompt,
            "stream": False,
            "options": {
                "temperature": self._config.OLLAMA_TEMPERATURE,
                "num_ctx": self._config.OLLAMA_NUM_CTX,
                "seed": self._config.OLLAMA_SEED,
                "repeat_penalty": self._config.OLLAMA_REPEAT_PENALTY,
            },
        }
        if system_instruction is not None:
            request_body["system"] = system_instruction
        if output_format is not None:
            request_body["format"] = output_format
        return request_body

    def _parse_generation_response(
        self, model: str, response: httpx.Response, http_ms: float
    ) -> LLMGeneration:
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

        load_ms = (payload.get("load_duration") or 0) / 1_000_000.0
        prompt_eval_ms = (payload.get("prompt_eval_duration") or 0) / 1_000_000.0
        eval_ms = (payload.get("eval_duration") or 0) / 1_000_000.0
        logger.info(
            "ollama_generate_timing model=%s http_ms=%.1f load_ms=%.1f "
            "prompt_eval_ms=%.1f eval_ms=%.1f prompt_tokens=%s eval_tokens=%s",
            model,
            http_ms,
            load_ms,
            prompt_eval_ms,
            eval_ms,
            payload.get("prompt_eval_count"),
            payload.get("eval_count"),
        )

        return LLMGeneration(
            model=model,
            response=generated_text,
        )

    async def generate(
        self,
        prompt: str,
        *,
        system_instruction: str | None = None,
        output_format: str | dict[str, object] | None = None,
    ) -> LLMGeneration:
        url, model = self._validate_config()
        request_body = self._build_request_body(
            model,
            prompt,
            system_instruction=system_instruction,
            output_format=output_format,
        )

        start_time = time.perf_counter()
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

        http_ms = (time.perf_counter() - start_time) * 1000.0
        return self._parse_generation_response(model, response, http_ms)

    def generate_sync(
        self,
        prompt: str,
        *,
        system_instruction: str | None = None,
        output_format: str | dict[str, object] | None = None,
    ) -> LLMGeneration:
        url, model = self._validate_config()
        request_body = self._build_request_body(
            model,
            prompt,
            system_instruction=system_instruction,
            output_format=output_format,
        )
        transport = self._sync_transport
        if transport is None and isinstance(self._transport, httpx.BaseTransport):
            transport = self._transport

        start_time = time.perf_counter()
        try:
            with httpx.Client(
                timeout=self._config.OLLAMA_TIMEOUT_SECONDS,
                transport=transport,
            ) as client:
                response = client.post(url, json=request_body)
        except httpx.TimeoutException as exc:
            raise OllamaTimeoutError("Ollama inference timed out.") from exc
        except httpx.RequestError as exc:
            raise OllamaUnavailableError("Ollama service is unavailable.") from exc

        http_ms = (time.perf_counter() - start_time) * 1000.0
        return self._parse_generation_response(model, response, http_ms)


def generate_json(
    *,
    prompt: str,
    system_instruction: str,
    response_model: type[ResponseModel],
    service: OllamaLLMService | None = None,
) -> ResponseModel:
    llm_service = service or OllamaLLMService()
    output_schema = response_model.model_json_schema(by_alias=True)
    try:
        generation = llm_service.generate_sync(
            prompt=prompt,
            system_instruction=system_instruction,
            output_format=output_schema,
        )
        return response_model.model_validate_json(generation.response)
    except (OllamaResponseError, ValidationError) as exc:
        logger.warning("Ollama response did not match the requested schema.")
        raise ModelOutputError("Ollama returned invalid structured output.") from exc
