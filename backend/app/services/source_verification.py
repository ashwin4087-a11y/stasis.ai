import re


def find_verbatim_source_match(source: str, quote: str) -> str | None:
    """Return the matching source substring when quote whitespace differs only."""
    words = quote.split()
    if not words:
        return None
    pattern = r"\s+".join(re.escape(word) for word in words)
    match = re.search(pattern, source)
    return match.group(0) if match else None
