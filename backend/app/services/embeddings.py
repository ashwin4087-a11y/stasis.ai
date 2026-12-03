import logging
from functools import lru_cache

from app.core.config import settings
from app.core.errors import BackendConfigurationError, ModelOutputError, ModelProviderError

logger = logging.getLogger(__name__)


@lru_cache(maxsize=1)
def _embedding_model():
    if not settings.SENTENCE_TRANSFORMER_MODEL_NAME:
        raise BackendConfigurationError(
            "SENTENCE_TRANSFORMER_MODEL_NAME is not configured."
        )
    try:
        from sentence_transformers import SentenceTransformer

        return SentenceTransformer(settings.SENTENCE_TRANSFORMER_MODEL_NAME)
    except Exception as exc:
        logger.exception("Could not load the configured sentence embedding model.")
        raise ModelProviderError("Sentence embedding model could not be loaded.") from exc


@lru_cache(maxsize=1)
def _cross_encoder():
    if not settings.CROSS_ENCODER_MODEL_NAME:
        raise BackendConfigurationError("CROSS_ENCODER_MODEL_NAME is not configured.")
    try:
        from sentence_transformers import CrossEncoder

        return CrossEncoder(settings.CROSS_ENCODER_MODEL_NAME)
    except Exception as exc:
        logger.exception("Could not load the configured cross-encoder model.")
        raise ModelProviderError("Cross-encoder model could not be loaded.") from exc


def embed_texts(texts: list[str]) -> list[list[float]]:
    if not texts:
        return []
    try:
        vectors = _embedding_model().encode(
            texts,
            normalize_embeddings=True,
            convert_to_numpy=True,
            show_progress_bar=False,
        )
        result = vectors.tolist()
    except (BackendConfigurationError, ModelProviderError):
        raise
    except Exception as exc:
        logger.exception("Sentence embedding generation failed.")
        raise ModelProviderError("Sentence embedding generation failed.") from exc

    if len(result) != len(texts) or any(
        len(vector) != settings.EMBEDDING_DIMENSIONS for vector in result
    ):
        raise ModelOutputError(
            "Embedding output dimensions do not match EMBEDDING_DIMENSIONS."
        )
    return result


def rerank(query: str, passages: list[str]) -> list[float]:
    if not passages:
        return []
    try:
        scores = _cross_encoder().predict(
            [(query, passage) for passage in passages],
            show_progress_bar=False,
        )
        result = scores.tolist()
    except (BackendConfigurationError, ModelProviderError):
        raise
    except Exception as exc:
        logger.exception("Cross-encoder reranking failed.")
        raise ModelProviderError("Cross-encoder reranking failed.") from exc

    if len(result) != len(passages):
        raise ModelOutputError("Cross-encoder returned an unexpected number of scores.")
    return [float(score) for score in result]


def warmup_local_models() -> None:
    """Eagerly load local embedding and cross-encoder models when enabled."""
    _embedding_model()
    _cross_encoder()
