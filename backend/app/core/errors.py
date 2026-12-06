class BackendConfigurationError(RuntimeError):
    """Raised when a required backend setting is missing."""


class ModelProviderError(RuntimeError):
    """Raised when the configured model provider cannot return a response."""


class ModelOutputError(RuntimeError):
    """Raised when model output does not satisfy the endpoint contract."""


class InvalidPDFError(ValueError):
    """Raised when a PDF is invalid or contains no extractable text."""


class DuplicateDocumentError(RuntimeError):
    """Raised when the same PDF content has already been ingested."""


class DocumentNotFoundError(LookupError):
    """Raised when a requested document ID does not exist."""


class FileStorageError(RuntimeError):
    """Raised when an uploaded PDF cannot be stored on the configured filesystem."""
