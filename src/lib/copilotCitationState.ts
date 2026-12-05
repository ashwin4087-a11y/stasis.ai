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
