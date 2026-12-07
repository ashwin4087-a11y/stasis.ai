import re
from difflib import SequenceMatcher

_WORD_SPAN_PATTERN = re.compile(r"[A-Za-z0-9]+(?:'[A-Za-z]+)?")
_NUMBER_PATTERN = re.compile(r"\d+(?:\.\d+)?")
_COMMA_NUMBER_PATTERN = re.compile(r"(?<=\d),(?=\d{3}(?!\d))")
_SENTENCE_SPLIT_PATTERN = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\"(\[])")
_ELLIPSIS_SPLIT_PATTERN = re.compile(r"\s*(?:\u2026|\.\.\.)\s*")
_NEGATION_TOKENS = frozenset(
    {
        "not",
        "no",
        "nor",
        "neither",
        "never",
        "none",
        "without",
        "unless",
        "except",
        "exempt",
        "cannot",
        "can't",
        "won't",
        "don't",
        "doesn't",
        "didn't",
        "isn't",
        "aren't",
        "wasn't",
        "weren't",
        "shouldn't",
        "mustn't",
        "couldn't",
        "wouldn't",
    }
)
_QUOTE_STOPWORDS = frozenset(
    {
        "a", "an", "and", "are", "as", "at", "be", "been", "by", "for", "from",
        "had", "has", "have", "in", "into", "is", "it", "its", "of", "on", "or",
        "that", "the", "their", "them", "these", "they", "this", "those", "to",
        "was", "were", "with",
    }
)
_CHAR_NORMALIZATIONS: dict[str, str] = {
    "\ufb00": "ff",
    "\ufb01": "fi",
    "\ufb02": "fl",
    "\ufb03": "ffi",
    "\ufb04": "ffl",
    "\u2018": "'",
    "\u2019": "'",
    "\u201c": '"',
    "\u201d": '"',
    "\u2013": "-",
    "\u2014": "-",
    "\u2010": "-",
    "\u2011": "-",
    "\u2212": "-",
    "\u03f5": "\u03b5",
    "\u03d5": "\u03c6",
    "\u2219": "\u00b7",
    "\u22c5": "\u00b7",
}


def _project_text(
    text: str, *, fold_broken_hyphens: bool = False
) -> tuple[str, list[tuple[int, int]]]:
    """Project PDF text into normalized form while keeping exact original slice bounds."""
    out_chars: list[str] = []
    spans: list[tuple[int, int]] = []
    length = len(text)
    index = 0
    while index < length:
        ch = text[index]
        if ch == "\u00ad":
            # Soft hyphen injected by PDF layout engines.
            index += 1
            continue
        if ch.isspace():
            ws_start = index
            while index < length and text[index].isspace():
                index += 1
            if out_chars and out_chars[-1] != " ":
                out_chars.append(" ")
                spans.append((ws_start, index))
            continue
        if ch == "-" and index + 1 < length and text[index + 1].isspace():
            prev_is_alpha = bool(out_chars and out_chars[-1].isalpha())
            lookahead = index + 1
            while lookahead < length and text[lookahead].isspace():
                lookahead += 1
            next_is_alpha = lookahead < length and text[lookahead].isalpha()
            if prev_is_alpha and next_is_alpha:
                if fold_broken_hyphens:
                    # Fold PDF word-wrap hyphen+whitespace ("multi-\nplicative" -> "multiplicative").
                    index = lookahead
                    continue
                # Collapse compound hyphen+whitespace ("English-\nto-German" -> "English-to-German").
                out_chars.append("-")
                spans.append((index, lookahead))
                index = lookahead
                continue
        replacement = _CHAR_NORMALIZATIONS.get(ch, ch)
        for rep_ch in replacement:
            out_chars.append(rep_ch)
            spans.append((index, index + 1))
        index += 1
    if out_chars and out_chars[-1] == " ":
        out_chars.pop()
        spans.pop()
    return "".join(out_chars), spans


def _normalize_query_text(text: str, *, fold_hyphens: bool = False) -> str:
    projected, _ = _project_text(text.strip(), fold_broken_hyphens=fold_hyphens)
    if fold_hyphens:
        projected = re.sub(r"(?<=[A-Za-z])-(?=[A-Za-z])", "", projected)
    return projected


def find_verbatim_source_match(source: str, quote: str) -> str | None:
    """Return the matching source substring, tolerating PDF line-wrap splits, ligatures, and whitespace."""
    if not quote.strip() or not source:
        return None
    words = quote.split()
    pattern = r"\s+".join(re.escape(word) for word in words)
    direct = re.search(pattern, source)
    if direct:
        return direct.group(0)

    # Pass 1: normalized quotes/ligatures/whitespace & compound hyphens ("English- to-German").
    norm_quote = _normalize_query_text(quote, fold_hyphens=False)
    if norm_quote:
        proj_text, spans = _project_text(source, fold_broken_hyphens=False)
        hit = proj_text.find(norm_quote)
        if hit != -1:
            end_pos = hit + len(norm_quote) - 1
            return source[spans[hit][0] : spans[end_pos][1]]

    # Pass 2: fold PDF line-wrap split words ("multi- plicative" / "multi-\nplicative" vs "multiplicative").
    folded_quote = _normalize_query_text(quote, fold_hyphens=True)
    if folded_quote and ("-" in source or "\u00ad" in source):
        proj_folded, folded_spans = _project_text(source, fold_broken_hyphens=True)
        proj_folded_no_hyphen_chars: list[str] = []
        proj_folded_no_hyphen_spans: list[tuple[int, int]] = []
        for idx, ch in enumerate(proj_folded):
            if (
                ch == "-"
                and idx > 0
                and idx + 1 < len(proj_folded)
                and proj_folded[idx - 1].isalpha()
                and proj_folded[idx + 1].isalpha()
            ):
                continue
            proj_folded_no_hyphen_chars.append(ch)
            proj_folded_no_hyphen_spans.append(folded_spans[idx])
        collapsed_src = "".join(proj_folded_no_hyphen_chars)
        hit = collapsed_src.find(folded_quote)
        if hit != -1:
            end_pos = hit + len(folded_quote) - 1
            matched = source[
                proj_folded_no_hyphen_spans[hit][0] : proj_folded_no_hyphen_spans[end_pos][1]
            ]
            if _guards_pass(quote, matched):
                return matched
    return None


def _token_source_words(text: str) -> list[str]:
    projected, _ = _project_text(text, fold_broken_hyphens=True)
    return [m.group(0).lower() for m in _WORD_SPAN_PATTERN.finditer(projected)]


def _content_tokens(text: str) -> set[str]:
    return {
        token
        for token in _token_source_words(text)
        if token not in _QUOTE_STOPWORDS
    }


def _numbers(text: str) -> set[str]:
    decomma = _COMMA_NUMBER_PATTERN.sub("", text)
    return set(_NUMBER_PATTERN.findall(decomma))


def _negations(text: str) -> set[str]:
    return {token for token in _token_source_words(text) if token in _NEGATION_TOKENS}


def _guards_pass(candidate_quote: str, extracted: str) -> bool:
    if not _numbers(candidate_quote).issubset(_numbers(extracted)):
        return False
    if _negations(candidate_quote) != _negations(extracted):
        return False
    return True


def _trim_incomplete_tail(
    extracted: str, quote_content: set[str], candidate_quote: str
) -> str:
    """Trim a dangling mid-sentence fragment if a complete sentence prefix keeps support."""
    if extracted.endswith((".", "!", "?", '"', ")")):
        return extracted
    sentence_ends = [m.end() for m in re.finditer(r"[.!?](?=\s|$)", extracted)]
    if not sentence_ends:
        return extracted
    trimmed = extracted[: sentence_ends[-1]].strip()
    if not trimmed:
        return extracted
    trimmed_content = _content_tokens(trimmed)
    if (
        len(trimmed_content) >= 4
        and quote_content
        and len(quote_content & trimmed_content) / len(quote_content) >= 0.55
        and _guards_pass(candidate_quote, trimmed)
    ):
        return trimmed
    return extracted


def _sentence_spans(source_text: str) -> list[str]:
    breaks = [0]
    for m in _SENTENCE_SPLIT_PATTERN.finditer(source_text):
        breaks.append(m.end())
    breaks.append(len(source_text))
    sentences = [
        source_text[breaks[i] : breaks[i + 1]].strip()
        for i in range(len(breaks) - 1)
    ]
    return [s for s in sentences if s]


def extract_supporting_verbatim_span(
    source_text: str,
    candidate_quote: str,
    *,
    claim_text: str = "",
) -> str | None:
    """Deterministically extract a verbatim supporting span from source_text."""
    if not source_text.strip() or not candidate_quote.strip():
        return None

    direct = find_verbatim_source_match(source_text, candidate_quote)
    if direct is not None:
        return direct

    # Recover leading complete sentence(s) when an LLM quote clips near schema maxLength (300 chars).
    quote_sentences = _sentence_spans(candidate_quote)
    if len(quote_sentences) >= 2 and quote_sentences[0].endswith((".", "!", "?")):
        first_sent_match = find_verbatim_source_match(source_text, quote_sentences[0])
        if first_sent_match is not None:
            if _guards_pass(candidate_quote, first_sent_match):
                return first_sent_match
            tail_words = [
                m.group(0)
                for m in _WORD_SPAN_PATTERN.finditer(quote_sentences[-1])
            ]
            clipped_near_limit = len(candidate_quote) >= 200 and not candidate_quote.rstrip().endswith(
                (".", "!", "?", '"', ")")
            )
            if clipped_near_limit and len(tail_words) >= 4:
                tail_prefix = " ".join(tail_words[:4])
                after_idx = source_text.find(first_sent_match)
                if after_idx != -1:
                    following = source_text[after_idx + len(first_sent_match) :]
                    if (
                        find_verbatim_source_match(following, tail_prefix) is not None
                        or re.search(
                            r"\s+".join(re.escape(w) for w in tail_words[:4]),
                            following,
                            re.IGNORECASE,
                        )
                        is not None
                    ):
                        return first_sent_match

    src_tokens = [
        (m.group(0).lower(), m.start(), m.end())
        for m in _WORD_SPAN_PATTERN.finditer(source_text)
    ]
    q_tokens = [m.group(0).lower() for m in _WORD_SPAN_PATTERN.finditer(candidate_quote)]
    if len(q_tokens) >= 12 and len(set(q_tokens)) / len(q_tokens) < 0.45:
        return None
    q_content = _content_tokens(candidate_quote)

    if len(q_tokens) >= 4 and src_tokens:
        src_words = [t[0] for t in src_tokens]
        blocks = [
            b
            for b in SequenceMatcher(None, src_words, q_tokens, autojunk=False).get_matching_blocks()
            if b.size > 0
        ]
        # Group matching blocks separated by small token gaps into candidate spans.
        clusters: list[list] = []
        for blk in blocks:
            if not clusters:
                clusters.append([blk])
                continue
            prev = clusters[-1][-1]
            if blk.a - (prev.a + prev.size) <= 6 and blk.b - (prev.b + prev.size) <= 6:
                clusters[-1].append(blk)
            else:
                clusters.append([blk])

        best_span: str | None = None
        best_score = -1.0
        for cluster in clusters:
            first_a = cluster[0].a
            last_a_end = cluster[-1].a + cluster[-1].size
            matched = sum(b.size for b in cluster)
            span_len = last_a_end - first_a
            if (
                matched >= 4
                and matched / len(q_tokens) >= 0.65
                and matched / span_len >= 0.60
            ):
                extracted = source_text[src_tokens[first_a][1] : src_tokens[last_a_end - 1][2]].strip()
                extracted = _trim_incomplete_tail(extracted, q_content, candidate_quote)
                if _guards_pass(candidate_quote, extracted) and matched > best_score:
                    best_score = float(matched)
                    best_span = extracted
        if best_span is not None:
            return best_span

    # Fallback: sentence / 2-sentence window matching inside source_text only.
    if len(q_content) < 4:
        return None
    sentences = _sentence_spans(source_text)
    windows: list[str] = []
    for i, sent in enumerate(sentences):
        if len(sent) <= 450:
            windows.append(sent)
        if i + 1 < len(sentences):
            combined = f"{sent} {sentences[i + 1]}"
            if len(combined) <= 450 and find_verbatim_source_match(source_text, combined) is not None:
                windows.append(combined)

    claim_content = _content_tokens(claim_text)
    best_window: str | None = None
    best_rank: tuple[float, int, int] = (0.0, -1, 0)
    for window in windows:
        w_content = _content_tokens(window)
        if not w_content:
            continue
        coverage = len(q_content & w_content) / len(q_content)
        if coverage < 0.60:
            continue
        if not _guards_pass(candidate_quote, window):
            continue
        if find_verbatim_source_match(source_text, window) is None:
            continue
        claim_overlap = len(claim_content & w_content)
        rank = (round(coverage, 4), claim_overlap, -len(window))
        if rank > best_rank:
            best_rank = rank
            best_window = window
    return best_window


def extract_verified_segments(
    passage_text: str, page_text: str, candidate_quote: str
) -> list[str] | None:
    """Recover contiguous verbatim spans when a quote joins multiple sentences or ellipses."""
    if not passage_text.strip() or not page_text.strip() or not candidate_quote.strip():
        return None

    ellipsis_parts = [
        part.strip()
        for part in _ELLIPSIS_SPLIT_PATTERN.split(candidate_quote)
        if part.strip()
    ]
    segments: list[str] = []
    for part in ellipsis_parts:
        sub_sentences = _sentence_spans(part)
        if sub_sentences:
            segments.extend(sub_sentences)
        else:
            segments.append(part)

    if len(segments) < 2:
        return None

    verified: list[str] = []
    seen: set[str] = set()
    for segment in segments:
        if len(_token_source_words(segment)) < 3:
            return None
        passage_match = find_verbatim_source_match(passage_text, segment)
        if passage_match is None:
            passage_match = extract_supporting_verbatim_span(passage_text, segment)
        if passage_match is None:
            return None
        page_match = find_verbatim_source_match(page_text, passage_match)
        if page_match is None or not _guards_pass(segment, page_match):
            return None
        if page_match not in seen:
            seen.add(page_match)
            verified.append(page_match)

    if not verified or not _guards_pass(candidate_quote, " ".join(verified)):
        return None
    return verified


def has_integrity_conflict(source_text: str, candidate_quote: str) -> bool:
    """Return True when candidate_quote alters numbers/negations or loops tokens vs source_text."""
    q_tokens = _token_source_words(candidate_quote)
    if len(q_tokens) >= 12 and len(set(q_tokens)) / len(q_tokens) < 0.45:
        return True
    if not _numbers(candidate_quote).issubset(_numbers(source_text)):
        return True
    quote_negs = _negations(candidate_quote)
    source_negs = _negations(source_text)
    if not quote_negs.issubset(source_negs):
        return True

    q_content = _content_tokens(candidate_quote)
    if len(q_content) >= 4 and source_negs:
        for sentence in _sentence_spans(source_text):
            sent_negs = _negations(sentence)
            if not sent_negs:
                continue
            sent_content = _content_tokens(sentence)
            if sent_content and len(q_content & sent_content) / len(q_content) >= 0.55:
                if quote_negs != sent_negs:
                    return True
    return False
