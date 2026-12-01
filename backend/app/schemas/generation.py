"""Request and response models for local copilot generation."""

from typing import Literal

from pydantic import BaseModel, Field, field_validator


class GenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=8000)

    @field_validator("prompt")
    @classmethod
    def strip_and_validate_prompt(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("prompt cannot be empty.")
        return cleaned


class GenerateResponse(BaseModel):
    model: str
    response: str
    provider: Literal["ollama"] = "ollama"
