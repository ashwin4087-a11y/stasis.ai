import type { CopilotCitation } from './api';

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
