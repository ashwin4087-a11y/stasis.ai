import logging
import sys


def setup_logging() -> None:
    """Configure structured console logging for STASIS.ai backend services."""
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
        stream=sys.stdout,
    )
