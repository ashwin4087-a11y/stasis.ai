"""Local inference and structured JSON generation through the Ollama generate API."""

from dataclasses import dataclass
import logging
import time
from typing import TypeVar
from urllib.parse import urlsplit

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
        parsed = urlsplit(base_url)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise BackendConfigurationError("OLLAMA_BASE_URL must be a valid HTTP(S) URL.")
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

        if isinstance(payload, dict) and isinstance(payload.get("error"), str):
            logger.error("Ollama returned error payload: %s", payload["error"])
            raise OllamaProviderError("Ollama returned an error response.")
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
        timeout = httpx.Timeout(
            self._config.OLLAMA_TIMEOUT_SECONDS,
            connect=min(10.0, self._config.OLLAMA_TIMEOUT_SECONDS),
        )
        try:
            async with httpx.AsyncClient(
                timeout=timeout,
                transport=self._transport,
            ) as client:
                response = await client.post(url, json=request_body)
        except httpx.InvalidURL as exc:
            raise BackendConfigurationError("OLLAMA_BASE_URL is invalid.") from exc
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
        timeout = httpx.Timeout(
            self._config.OLLAMA_TIMEOUT_SECONDS,
            connect=min(10.0, self._config.OLLAMA_TIMEOUT_SECONDS),
        )
        try:
            with httpx.Client(
                timeout=timeout,
                transport=transport,
            ) as client:
                response = client.post(url, json=request_body)
        except httpx.InvalidURL as exc:
            raise BackendConfigurationError("OLLAMA_BASE_URL is invalid.") from exc
        except httpx.TimeoutException as exc:
            raise OllamaTimeoutError("Ollama inference timed out.") from exc
        except httpx.RequestError as exc:
            raise OllamaUnavailableError("Ollama service is unavailable.") from exc

        http_ms = (time.perf_counter() - start_time) * 1000.0
        return self._parse_generation_response(model, response, http_ms)


def _strip_json_fences(raw_text: str) -> str:
    stripped = raw_text.strip()
    if stripped.startswith("```"):
        lines = stripped.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        return "\n".join(lines).strip()
    return stripped


def generate_json(
    *,
    prompt: str,
    system_instruction: str,
    response_model: type[ResponseModel],
    service: OllamaLLMService | None = None,
) -> ResponseModel:
    llm_service = service or OllamaLLMService()
    output_schema = response_model.model_json_schema(by_alias=True)
    last_error: Exception | None = None
    active_prompt = prompt
    for attempt in range(2):
        try:
            generation = llm_service.generate_sync(
                prompt=active_prompt,
                system_instruction=system_instruction,
                output_format=output_schema,
            )
            cleaned_response = _strip_json_fences(generation.response)
            return response_model.model_validate_json(cleaned_response)
        except (OllamaResponseError, ValidationError) as exc:
            last_error = exc
            if attempt == 0:
                logger.warning(
                    "Ollama structured JSON failed validation on attempt 1; retrying once."
                )
                active_prompt = (
                    f"{prompt}\n\n"
                    "FORMAT CORRECTION: Your previous output was not valid JSON matching "
                    "the required schema. Return ONLY raw valid JSON matching every required field."
                )
    logger.warning("Ollama response did not match the requested schema.")
    raise ModelOutputError("Ollama returned invalid structured output.") from last_error
