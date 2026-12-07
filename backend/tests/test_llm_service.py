import asyncio
import json

import httpx
import pytest
from pydantic import BaseModel

from app.core.config import Settings
from app.core.errors import BackendConfigurationError, ModelOutputError
from app.services.llm_service import (
    OllamaLLMService,
    OllamaProviderError,
    OllamaResponseError,
    OllamaTimeoutError,
    OllamaUnavailableError,
    generate_json,
)


def make_service(handler, **settings_overrides) -> OllamaLLMService:
    config = Settings(_env_file=None, **settings_overrides)
    return OllamaLLMService(config, transport=httpx.MockTransport(handler))


def test_generate_sends_configured_model_and_returns_response() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "POST"
        assert str(request.url) == "http://ollama.test:11434/api/generate"
        assert json.loads(request.content) == {
            "model": "qwen2.5:7b",
            "prompt": "Explain an offer.",
            "stream": False,
            "options": {"temperature": 0.0, "num_ctx": 8192, "seed": 42, "repeat_penalty": 1.05},
        }
        return httpx.Response(
            200,
            json={"model": "qwen2.5:7b", "response": "A clear proposal.", "done": True},
        )

    service = make_service(
        handler,
        OLLAMA_BASE_URL="http://ollama.test:11434/",
        OLLAMA_MODEL="qwen2.5:7b",
        OLLAMA_TIMEOUT_SECONDS=30,
    )
    result = asyncio.run(service.generate("Explain an offer."))

    assert result.model == "qwen2.5:7b"
    assert result.response == "A clear proposal."


def test_generate_includes_optional_system_instruction_and_json_schema() -> None:
    output_schema = {"type": "object", "required": ["answer"]}

    def handler(request: httpx.Request) -> httpx.Response:
        assert json.loads(request.content) == {
            "model": "qwen2.5:3b",
            "prompt": "Answer using the evidence.",
            "stream": False,
            "options": {"temperature": 0.1, "num_ctx": 4096, "seed": 7, "repeat_penalty": 1.15},
            "system": "Use only the supplied evidence.",
            "format": output_schema,
        }
        return httpx.Response(
            200,
            json={"model": "qwen2.5:3b", "response": '{"answer":"supported"}'},
        )

    service = make_service(
        handler,
        OLLAMA_MODEL="qwen2.5:3b",
        OLLAMA_TEMPERATURE=0.1,
        OLLAMA_NUM_CTX=4096,
        OLLAMA_SEED=7,
        OLLAMA_REPEAT_PENALTY=1.15,
    )

    result = asyncio.run(
        service.generate(
            "Answer using the evidence.",
            system_instruction="Use only the supplied evidence.",
            output_format=output_schema,
        )
    )

    assert result.response == '{"answer":"supported"}'


@pytest.mark.parametrize(
    ("exception_type", "error_type"),
    [
        (httpx.ConnectError, OllamaUnavailableError),
        (httpx.TimeoutException, OllamaTimeoutError),
    ],
)
def test_generate_maps_transport_failures(exception_type, error_type) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise exception_type("request failed", request=request)

    service = make_service(handler)

    with pytest.raises(error_type):
        asyncio.run(service.generate("prompt"))


def test_generate_maps_unsuccessful_http_status() -> None:
    service = make_service(lambda _request: httpx.Response(503, text="internal details"))

    with pytest.raises(OllamaProviderError):
        asyncio.run(service.generate("prompt"))


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(200, text="not JSON"),
        httpx.Response(200, json={"unexpected": "shape"}),
        httpx.Response(200, json={"response": "  "}),
    ],
)
def test_generate_rejects_malformed_response(response: httpx.Response) -> None:
    service = make_service(lambda _request: response)

    with pytest.raises(OllamaResponseError):
        asyncio.run(service.generate("prompt"))


class _SampleOutput(BaseModel):
    answer: str
    count: int


def test_generate_json_sends_schema_and_validates_output() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        assert body["model"] == "qwen2.5:3b"
        assert body["system"] == "Return strict JSON."
        assert body["format"] == _SampleOutput.model_json_schema(by_alias=True)
        return httpx.Response(
            200,
            json={"model": "qwen2.5:3b", "response": '{"answer":"ok","count":2}'},
        )

    service = make_service(handler, OLLAMA_MODEL="qwen2.5:3b")
    result = generate_json(
        prompt="Extract values.",
        system_instruction="Return strict JSON.",
        response_model=_SampleOutput,
        service=service,
    )

    assert result == _SampleOutput(answer="ok", count=2)


@pytest.mark.parametrize(
    "raw_payload",
    [
        {"response": "not valid json"},
        {"response": '{"answer":"missing count"}'},
        {"unexpected": "missing response"},
    ],
)
def test_generate_json_rejects_invalid_structured_output(raw_payload: dict) -> None:
    service = make_service(lambda _request: httpx.Response(200, json=raw_payload))

    with pytest.raises(ModelOutputError):
        generate_json(
            prompt="Extract values.",
            system_instruction="Return strict JSON.",
            response_model=_SampleOutput,
            service=service,
        )


def test_generate_json_requires_ollama_configuration() -> None:
    service = make_service(
        lambda _request: httpx.Response(200, json={"response": "{}"}),
        OLLAMA_MODEL="",
    )

    with pytest.raises(BackendConfigurationError, match="OLLAMA_MODEL"):
        generate_json(
            prompt="Extract values.",
            system_instruction="Return strict JSON.",
            response_model=_SampleOutput,
            service=service,
        )


def test_generate_json_propagates_timeout_and_unavailable_errors() -> None:
    timeout_service = make_service(
        lambda request: (_ for _ in ()).throw(
            httpx.ReadTimeout("timed out", request=request)
        )
    )
    with pytest.raises(OllamaTimeoutError):
        generate_json(
            prompt="p",
            system_instruction="s",
            response_model=_SampleOutput,
            service=timeout_service,
        )

    unavailable_service = make_service(
        lambda request: (_ for _ in ()).throw(
            httpx.ConnectError("refused", request=request)
        )
    )
    with pytest.raises(OllamaUnavailableError):
        generate_json(
            prompt="p",
            system_instruction="s",
            response_model=_SampleOutput,
            service=unavailable_service,
        )


@pytest.mark.parametrize(
    "invalid_url",
    ["localhost:11434", "ftp://ollama.test:11434", "http://"],
)
def test_generate_rejects_invalid_ollama_base_url_as_configuration_error(
    invalid_url: str,
) -> None:
    service = make_service(
        lambda _req: httpx.Response(200, json={"response": "unused"}),
        OLLAMA_BASE_URL=invalid_url,
    )

    with pytest.raises(BackendConfigurationError, match="OLLAMA_BASE_URL"):
        asyncio.run(service.generate("prompt"))

    with pytest.raises(BackendConfigurationError, match="OLLAMA_BASE_URL"):
        service.generate_sync("prompt")
