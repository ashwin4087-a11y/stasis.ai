import type { CopilotCitation } from './api';

export interface CitationExchangeSlice {
  citations: readonly CopilotCitation[];
}

/**
 * Determine the Citation Inspector selection for a newly received Copilot
 * response. Zero-citation responses (including abstentions) return null so
 * previously inspected citations do not linger.
 */
export function resolveSelectedCitationForResponse(
  citations: readonly CopilotCitation[]
): CopilotCitation | null {
  return citations.length > 0 ? citations[0] : null;
}

/**
 * Determine which citations list belongs in the Citation Inspector's source
 * switcher: the exchange owning `selectedCitation`, or the latest exchange's
 * citations (which is empty after an abstention response).
 */
export function resolveInspectorSources(
  exchanges: readonly CitationExchangeSlice[],
  selectedCitation: CopilotCitation | null
): readonly CopilotCitation[] {
  if (exchanges.length === 0) return [];
  if (selectedCitation) {
    for (let i = exchanges.length - 1; i >= 0; i--) {
      const match = exchanges[i].citations.some(
        (cit) =>
          cit.documentId === selectedCitation.documentId &&
          cit.page === selectedCitation.page &&
          cit.verbatimQuote === selectedCitation.verbatimQuote
      );
      if (match) return exchanges[i].citations;
    }
  }
  return exchanges[exchanges.length - 1].citations;
}

/**
 * Format section & page anchor for UI badges and inspector headers, omitting
 * placeholder "Unlabeled page" section names when no heading was extracted.
 */
export function formatCitationLocation(
  section: string | null | undefined,
  page: number,
  style: 'short' | 'full' = 'short'
): string {
  const cleaned = (section || '').trim();
  const hasHeading =
    cleaned.length > 0 && cleaned.toLowerCase() !== 'unlabeled page';
  const pageLabel = style === 'full' ? `Page ${page}` : `p. ${page}`;
  return hasHeading ? `${cleaned} · ${pageLabel}` : pageLabel;
}

const INTERNAL_RETRIEVAL_TERMS_PATTERN =
  /\b(?:evidence\s*blocks?(?:\s*#?\d+)?|evidenceindex|retrieved\s+chunks?|chunk\s+index)\b/i;

/**
 * Sanitize LLM-authored verification notices at the presentation layer so internal
 * retrieval prompt labels (e.g. "Evidence Block 2") never leak into the UI.
 */
export function formatVerificationNotice(
  rawNotice: string | null | undefined,
  citationCount: number,
  abstentionTriggered: boolean
): string {
  const trimmed = (rawNotice || '').trim();
  if (!trimmed || INTERNAL_RETRIEVAL_TERMS_PATTERN.test(trimmed)) {
    if (abstentionTriggered || citationCount === 0) {
      return 'Abstained: No indexed source passages met grounded verification criteria.';
    }
    return `Grounded Answer Verification Passed: ${citationCount} ${
      citationCount === 1 ? 'citation' : 'citations'
    } verified verbatim against indexed source pages.`;
  }
  return trimmed;
}

/**
 * Remove a deleted document ID from cached Copilot chunk maps without mutating prior state.
 */
export function pruneDeletedDocumentFromChunkCache<T>(
  cache: Record<string, T>,
  deletedDocumentId: string
): Record<string, T> {
  if (!(deletedDocumentId in cache)) {
    return cache;
  }
  const next = { ...cache };
  delete next[deletedDocumentId];
  return next;
}

/**
 * Remove a deleted document ID from every collection's documentIds list.
 */
export function pruneDeletedDocumentFromCollections<
  T extends { documentIds: string[] },
>(collections: readonly T[], deletedDocumentId: string): T[] {
  return collections.map((collection) =>
    collection.documentIds.includes(deletedDocumentId)
      ? {
          ...collection,
          documentIds: collection.documentIds.filter(
            (id) => id !== deletedDocumentId
          ),
        }
      : collection
  );
}

/**
 * Remove a deleted document ID from an array of scoped document IDs.
 */
export function pruneDeletedDocumentIds(
  documentIds: readonly string[],
  deletedDocumentId: string
): string[] {
  return documentIds.includes(deletedDocumentId)
    ? documentIds.filter((id) => id !== deletedDocumentId)
    : [...documentIds];
}

/**
 * Determine whether the active Research Collection is empty and lacks any scoped
 * documents, so Copilot can prompt the user rather than querying zero documents.
 */
export function isEmptyScopedCollection(
  activeCollectionId: string | null,
  selectedDocumentIds: readonly string[]
): boolean {
  return activeCollectionId !== null && selectedDocumentIds.length === 0;
}

const CHAR_NORMALIZATIONS: Record<string, string> = {
  '\ufb00': 'ff',
  '\ufb01': 'fi',
  '\ufb02': 'fl',
  '\ufb03': 'ffi',
  '\ufb04': 'ffl',
  '\u2018': "'",
  '\u2019': "'",
  '\u201c': '"',
  '\u201d': '"',
  '\u2013': '-',
  '\u2014': '-',
  '\u2212': '-',
};

function isAsciiLetter(ch: string | undefined): boolean {
  return Boolean(ch && /^[A-Za-z]$/.test(ch));
}

function projectPdfText(
  text: string,
  foldBrokenHyphens: boolean
): { projected: string; spans: [number, number][] } {
  const outChars: string[] = [];
  const spans: [number, number][] = [];
  let index = 0;

  while (index < text.length) {
    const ch = text[index];
    if (ch === '\u00ad') {
      index += 1;
      continue;
    }
    if (/\s/.test(ch)) {
      const wsStart = index;
      while (index < text.length && /\s/.test(text[index])) {
        index += 1;
      }
      if (outChars.length > 0 && outChars[outChars.length - 1] !== ' ') {
        outChars.push(' ');
        spans.push([wsStart, index]);
      }
      continue;
    }
    if (ch === '-' && index + 1 < text.length && /\s/.test(text[index + 1])) {
      const prevAlpha = isAsciiLetter(outChars[outChars.length - 1]);
      let lookahead = index + 1;
      while (lookahead < text.length && /\s/.test(text[lookahead])) {
        lookahead += 1;
      }
      const nextAlpha = isAsciiLetter(text[lookahead]);
      if (prevAlpha && nextAlpha) {
        if (foldBrokenHyphens) {
          index = lookahead;
          continue;
        }
        outChars.push('-');
        spans.push([index, lookahead]);
        index = lookahead;
        continue;
      }
    }
    const replacement = CHAR_NORMALIZATIONS[ch] ?? ch;
    for (const repChar of replacement) {
      outChars.push(repChar);
      spans.push([index, index + 1]);
    }
    index += 1;
  }

  if (outChars.length > 0 && outChars[outChars.length - 1] === ' ') {
    outChars.pop();
    spans.pop();
  }
  return { projected: outChars.join(''), spans };
}

/**
 * Locate a verbatim quote inside a passage, tolerating whitespace, PDF ligatures,
 * and hyphenated line-wrap formatting differences (e.g. "self- attention" vs
 * "self-attention" and "multi-\nplicative" vs "multiplicative").
 */
export function findCitationMatchRange(
  passage: string,
  quote: string
): { start: number; end: number } | null {
  const words = quote.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const escaped = words.map((word) => {
    const subparts = word
      .split('-')
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return subparts.join('-\\s*');
  });
  try {
    const match = new RegExp(escaped.join('\\s+')).exec(passage);
    if (match) {
      return { start: match.index, end: match.index + match[0].length };
    }
  } catch {
    // Fall through to projected typography/de-hyphenation search.
  }

  const normQuote = projectPdfText(quote.trim(), false).projected;
  if (normQuote) {
    const { projected, spans } = projectPdfText(passage, false);
    const hit = projected.indexOf(normQuote);
    if (hit !== -1) {
      const endIdx = hit + normQuote.length - 1;
      return { start: spans[hit][0], end: spans[endIdx][1] };
    }
  }

  const foldedQuote = projectPdfText(quote.trim(), true).projected.replace(
    /([A-Za-z])-([A-Za-z])/g,
    '$1$2'
  );
  if (foldedQuote && (passage.includes('-') || passage.includes('\u00ad'))) {
    const { projected, spans } = projectPdfText(passage, true);
    const chars: string[] = [];
    const charSpans: [number, number][] = [];
    for (let i = 0; i < projected.length; i += 1) {
      if (
        projected[i] === '-' &&
        isAsciiLetter(projected[i - 1]) &&
        isAsciiLetter(projected[i + 1])
      ) {
        continue;
      }
      chars.push(projected[i]);
      charSpans.push(spans[i]);
    }
    const collapsed = chars.join('');
    const hit = collapsed.indexOf(foldedQuote);
    if (hit !== -1) {
      const endIdx = hit + foldedQuote.length - 1;
      return { start: charSpans[hit][0], end: charSpans[endIdx][1] };
    }
  }

  return null;
}

export interface PassageChunkLike {
  id: string;
  page_number: number;
  section_reference: string | null;
  content: string;
}

/**
 * Select the chunk (or combined same-page passage if a quote straddles chunks on
 * the cited page) that contains the cited verbatim quote cleanly. Never attaches a
 * highlight range to an unrelated chunk when no match exists.
 */
export function resolveCitationPassageMatch(
  chunks: readonly PassageChunkLike[],
  quote: string,
  citedPage: number
): {
  chunk: PassageChunkLike | null;
  range: { start: number; end: number } | null;
} {
  const samePage = chunks.filter((chunk) => chunk.page_number === citedPage);
  for (const chunk of samePage) {
    const range = findCitationMatchRange(chunk.content, quote);
    if (range) return { chunk, range };
  }
  for (const chunk of chunks) {
    const range = findCitationMatchRange(chunk.content, quote);
    if (range) return { chunk, range };
  }
  if (samePage.length > 1) {
    const combinedText = samePage.map((c) => c.content).join('\n\n');
    const combinedRange = findCitationMatchRange(combinedText, quote);
    if (combinedRange) {
      return {
        chunk: {
          id: `${samePage[0].id}-combined`,
          page_number: citedPage,
          section_reference: samePage[0].section_reference,
          content: combinedText,
        },
        range: combinedRange,
      };
    }
  }
  return { chunk: null, range: null };
}
