import json
import logging
from typing import TypeVar

from pydantic import BaseModel, ValidationError

from app.core.config import settings
from app.core.errors import BackendConfigurationError, ModelOutputError, ModelProviderError

logger = logging.getLogger(__name__)
ResponseModel = TypeVar("ResponseModel", bound=BaseModel)


def generate_json(
    *,
    prompt: str,
    system_instruction: str,
    response_model: type[ResponseModel],
) -> ResponseModel:
    if not settings.GEMINI_API_KEY:
        raise BackendConfigurationError("GEMINI_API_KEY is not configured.")
    if not settings.GEMINI_MODEL_NAME:
        raise BackendConfigurationError("GEMINI_MODEL_NAME is not configured.")

    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        response = client.models.generate_content(
            model=settings.GEMINI_MODEL_NAME,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                response_schema=response_model,
            ),
        )
    except Exception as exc:
        logger.exception("Gemini request failed.")
        raise ModelProviderError("Gemini request failed.") from exc

    response_text = response.text
    if not response_text:
        raise ModelOutputError("Gemini returned an empty response.")

    try:
        parsed = json.loads(response_text)
        return response_model.model_validate(parsed)
    except (json.JSONDecodeError, ValidationError) as exc:
        logger.warning("Gemini response did not match the requested schema.")
        raise ModelOutputError("Gemini returned invalid structured output.") from exc
