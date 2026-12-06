import logging
from functools import lru_cache
import threading

from app.core.config import settings
from app.core.errors import BackendConfigurationError, ModelOutputError, ModelProviderError

logger = logging.getLogger(__name__)
_embedding_lock = threading.Lock()
_cross_encoder_lock = threading.Lock()


@lru_cache(maxsize=1)
def _load_embedding_model():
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


def _embedding_model():
    with _embedding_lock:
        return _load_embedding_model()


@lru_cache(maxsize=1)
def _load_cross_encoder():
    if not settings.CROSS_ENCODER_MODEL_NAME:
        raise BackendConfigurationError("CROSS_ENCODER_MODEL_NAME is not configured.")
    try:
        from sentence_transformers import CrossEncoder

        return CrossEncoder(settings.CROSS_ENCODER_MODEL_NAME)
    except Exception as exc:
        logger.exception("Could not load the configured cross-encoder model.")
        raise ModelProviderError("Cross-encoder model could not be loaded.") from exc


def _cross_encoder():
    with _cross_encoder_lock:
        return _load_cross_encoder()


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

    if (
        not isinstance(result, list)
        or len(result) != len(texts)
        or any(
            not isinstance(vector, list)
            or len(vector) != settings.EMBEDDING_DIMENSIONS
            for vector in result
        )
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

    if not isinstance(result, list) or len(result) != len(passages):
        raise ModelOutputError("Cross-encoder returned an unexpected number of scores.")
    try:
        return [float(score) for score in result]
    except (TypeError, ValueError) as exc:
        raise ModelOutputError("Cross-encoder returned malformed scores.") from exc


def warmup_local_models() -> None:
    """Eagerly load local embedding and cross-encoder models when enabled."""
    _embedding_model()
    _cross_encoder()
