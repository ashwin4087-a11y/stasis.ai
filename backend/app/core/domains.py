"""Central domain profile registry for domain-aware research workflows."""

from collections.abc import Callable
from dataclasses import dataclass
import re
from typing import Literal

from app.core.prompts import (
    ACADEMIC_COPILOT_PROMPT_VERSION,
    ACADEMIC_COPILOT_SYSTEM_PROMPT,
    COPILOT_PROMPT_VERSION,
    COPILOT_SYSTEM_PROMPT,
)

DomainName = Literal["legal", "academic"]
HeadingDetector = Callable[[str, str | None], str | None]

_LEGAL_SECTION_PATTERN = re.compile(
    r"^\s*((?:section|sec\.?|rule|regulation|article|clause|part|chapter)"
    r"\s+[0-9A-Za-z]+(?:\s*\([^)]+\))*)(?=\s|[:.,;]|$)",
    re.IGNORECASE,
)

_ACADEMIC_NAMED_HEADING_PATTERN = re.compile(
    r"^(Abstract|Introduction|Background|Related\s+Work|"
    r"Method(?:ology|s)?|Experiments?|Experimental\s+Setup|"
    r"Evaluation|Results|Discussion|Limitations|"
    r"Future\s+Work|Conclusions?(?:\s+and\s+Future\s+Work)?|"
    r"Acknowledg(?:e)?ments?|Ethics\s+Statement|Broader\s+Impact|"
    r"References|Supplementary\s+Material|Attention\s+Visualizations|"
    r"Appendix(?:\s+[A-Z0-9]+(?:\.\d+)*)?(?:\s*[:.\-]\s*.+)?)\s*:?\s*$",
    re.IGNORECASE,
)
_ACADEMIC_ROMAN_HEADING_PATTERN = re.compile(
    r"^((?:I|II|III|IV|V|VI|VII|VIII|IX|X))\.\s+(.+)$"
)
_ACADEMIC_CAPTION_PREFIX_PATTERN = re.compile(
    r"^(?:Figure|Fig\.?|Table|Chart|Algorithm|Listing|Eq\.?|Equation|Theorem|Lemma|Proof)\b",
    re.IGNORECASE,
)
_ACADEMIC_NUMBER_ONLY_PATTERN = re.compile(
    r"^([1-9]\d?(?:\.\d{1,2}){0,3}|[A-Z]\.\d{1,2}(?:\.\d{1,2})?)\.?\s*$"
)
_ACADEMIC_NUMBERED_HEADING_PATTERN = re.compile(
    r"^([1-9]\d?(?:\.\d{1,2}){0,3}|[A-Z]\.\d{1,2}(?:\.\d{1,2})?)\.?\s+(.+)$"
)
_NON_HEADING_SYMBOLS = frozenset("=<>[]{}%\u2208\u221a\u00b7\u00b1")


def detect_legal_heading(line: str, next_line: str | None = None) -> str | None:
    """Detect statutory/legal section headings using the original legal rule."""
    del next_line
    match = _LEGAL_SECTION_PATTERN.match(line)
    return match.group(1).strip() if match else None


def _is_valid_academic_title(title: str) -> bool:
    normalized = " ".join(title.split())
    if not normalized or len(normalized) > 90:
        return False
    if _ACADEMIC_CAPTION_PREFIX_PATTERN.match(normalized):
        return False
    words = normalized.split()
    if len(words) > 10:
        return False
    if not normalized[0].isupper() or normalized[-1] in ".,;!?":
        return False
    if any(ch in _NON_HEADING_SYMBOLS for ch in normalized):
        return False
    return any(
        len(word) >= 2
        and word[0].isupper()
        and (any(ch.islower() for ch in word) or word.isupper())
        for word in words
    ) and any(any(ch.islower() for ch in word) for word in words)


def _is_plausible_section_number(section_num: str) -> bool:
    if "." in section_num or not section_num[0].isdigit():
        if section_num[0].isdigit():
            major = int(section_num.split(".", 1)[0])
            return 1 <= major <= 20
        return True
    return 1 <= int(section_num) <= 20


def detect_academic_heading(line: str, next_line: str | None = None) -> str | None:
    """Detect Abstract, Introduction, Conclusion, References, Appendix, Roman, and numbered headings."""
    normalized = " ".join(line.split())
    if not normalized or len(normalized) > 100:
        return None

    named_match = _ACADEMIC_NAMED_HEADING_PATTERN.match(normalized)
    if named_match and normalized[0].isupper() and not normalized.endswith("."):
        return normalized.rstrip(":").strip()

    roman_match = _ACADEMIC_ROMAN_HEADING_PATTERN.match(normalized)
    if roman_match:
        numeral, title = roman_match.group(1), roman_match.group(2)
        if _is_valid_academic_title(title):
            return f"{numeral}. {title.rstrip(':').strip()}"

    inline_match = _ACADEMIC_NUMBERED_HEADING_PATTERN.match(normalized)
    if inline_match:
        section_num, title = inline_match.group(1), inline_match.group(2)
        if _is_plausible_section_number(section_num) and _is_valid_academic_title(title):
            return f"{section_num} {title.rstrip(':').strip()}"

    num_only_match = _ACADEMIC_NUMBER_ONLY_PATTERN.match(normalized)
    if num_only_match and next_line:
        section_num = num_only_match.group(1)
        next_normalized = " ".join(next_line.split())
        if (
            _is_plausible_section_number(section_num)
            and ":" not in next_normalized
            and _is_valid_academic_title(next_normalized)
        ):
            return f"{section_num} {next_normalized.rstrip(':').strip()}"

    return None


@dataclass(frozen=True)
class DomainProfile:
    name: DomainName
    label: str
    prompt_version: str
    system_prompt: str
    apply_temporal_filtering: bool
    include_legal_metadata_in_prompt: bool
    detect_heading: HeadingDetector
    empty_retrieval_summary: str
    empty_retrieval_inference: str
    empty_retrieval_notice: str
    default_verification_notice: str


LEGAL_DOMAIN_PROFILE = DomainProfile(
    name="legal",
    label="Legal Research",
    prompt_version=COPILOT_PROMPT_VERSION,
    system_prompt=COPILOT_SYSTEM_PROMPT,
    apply_temporal_filtering=True,
    include_legal_metadata_in_prompt=True,
    detect_heading=detect_legal_heading,
    empty_retrieval_summary=(
        "Insufficient evidence in the indexed legal documents to answer this question."
    ),
    empty_retrieval_inference=(
        "No relevant passages met the configured retrieval criteria for this date."
    ),
    empty_retrieval_notice=(
        "No answer was generated because no relevant evidence was retrieved. "
        "STASIS identifies potential relationships and does not constitute legal advice."
    ),
    default_verification_notice=(
        "Grounded answer verification passed: citations verified verbatim against "
        "selected passages and extracted source pages. STASIS identifies evidence-backed "
        "relationships and does not constitute legal or professional advice."
    ),
)

ACADEMIC_DOMAIN_PROFILE = DomainProfile(
    name="academic",
    label="Academic Research",
    prompt_version=ACADEMIC_COPILOT_PROMPT_VERSION,
    system_prompt=ACADEMIC_COPILOT_SYSTEM_PROMPT,
    apply_temporal_filtering=False,
    include_legal_metadata_in_prompt=False,
    detect_heading=detect_academic_heading,
    empty_retrieval_summary=(
        "Insufficient evidence in the indexed academic documents to answer this question."
    ),
    empty_retrieval_inference=(
        "No relevant passages met the configured retrieval criteria in the selected documents."
    ),
    empty_retrieval_notice=(
        "No answer was generated because no relevant evidence was retrieved from the "
        "selected academic documents."
    ),
    default_verification_notice=(
        "Grounded answer verification passed: citations verified verbatim against "
        "selected paper passages and extracted source pages."
    ),
)

DOMAIN_PROFILES: dict[str, DomainProfile] = {
    "legal": LEGAL_DOMAIN_PROFILE,
    "academic": ACADEMIC_DOMAIN_PROFILE,
}


def get_domain_profile(domain: str | None = None) -> DomainProfile:
    """Return the configured domain profile, defaulting to the legal workflow."""
    key = "legal" if domain is None else domain.strip().lower()
    profile = DOMAIN_PROFILES.get(key)
    if profile is None:
        supported = ", ".join(DOMAIN_PROFILES)
        raise ValueError(f"Unsupported domain {domain!r}. Expected one of: {supported}.")
    return profile
