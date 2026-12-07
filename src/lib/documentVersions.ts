import type { LegalDocument } from '../types/stasis.ts';

/**
 * Resolves a document's version from live uploaded documents first, then optional
 * fallback sample records, without fabricating missing version lineage.
 */
export function resolveDocumentVersionLookup(
  docId: string,
  documents: LegalDocument[] = [],
  sampleDocuments: LegalDocument[] = []
): {
  version: string;
  verified: boolean;
} {
  const liveFound = documents.find((d) => d.id === docId);
  if (liveFound) {
    const resolvedVersion =
      liveFound.version && liveFound.version !== 'Uploaded source'
        ? liveFound.version
        : 'Indexed PDF';
    return { version: resolvedVersion, verified: true };
  }
  const found = sampleDocuments.find((d) => d.id === docId);
  if (found && found.version) {
    return { version: found.version, verified: true };
  }
  return { version: 'Indexed PDF', verified: false };
}

/**
 * Picks sensible default base/target PDFs for the Version Diff selector,
 * preferring an adjacent sibling pair from a resolved document family when present.
 */
export function pickDefaultVersionPair(documents: LegalDocument[]): {
  baseId: string;
  targetId: string;
} {
  if (documents.length === 0) {
    return { baseId: '', targetId: '' };
  }
  const versionedTarget =
    documents.find((doc) => Boolean(doc.previousVersionId)) ||
    documents.find((doc) => (doc.totalVersions ?? 1) >= 2);
  const target = versionedTarget || documents[0];
  const base =
    (versionedTarget?.previousVersionId &&
      documents.find((doc) => doc.id === versionedTarget.previousVersionId)) ||
    documents.find((doc) => doc.id !== target.id) ||
    target;
  return { baseId: base.id, targetId: target.id };
}
