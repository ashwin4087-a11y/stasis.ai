import React, { useEffect, useState } from 'react';
import { LegalDocument, LegalFinding } from '../types/stasis';
import {
  CheckCircle,
  Warning,
  Question,
  ShieldWarning,
  FileText,
  Scales,
  ArrowRight,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  WorkspaceEmptyState,
  WorkspaceSkeleton,
  getDocumentVersionById,
} from './shared/WorkspaceStates';
import { stasisApi, toIsoDateOrNull } from '../lib/api';

interface ComparisonViewerProps {
  documents?: LegalDocument[];
  sampleDocuments?: LegalDocument[];
  findings: LegalFinding[];
  sampleFindings?: LegalFinding[];
  selectedFindingId?: string;
  onSelectFindingId?: (id: string) => void;
  onAddFinding?: (finding: LegalFinding) => void;
  onAddDocument?: (doc: LegalDocument) => void;
  onUpdateFindingStatus: (
    id: string,
    status: LegalFinding['reviewStatus'],
    notes?: string
  ) => void;
  mode?: 'comparison' | 'findings';
  onOpenInComparison?: (findingId: string) => void;
}

interface ProvisionDraft {
  documentId: string;
  documentTitle: string;
  section: string;
  page: number;
  text: string;
  jurisdiction: string;
  publicationDate: string;
  commencementDate: string;
  effectiveFrom: string;
  effectiveUntil: string;
}

function buildDraftFromDocument(
  doc: LegalDocument | undefined,
  provisionIndex = 0
): ProvisionDraft {
  if (!doc) {
    return {
      documentId: 'CUSTOM-PROVISION',
      documentTitle: 'Custom provision',
      section: 'Section 1',
      page: 1,
      text: '',
      jurisdiction: 'Central',
      publicationDate: '',
      commencementDate: '',
      effectiveFrom: '',
      effectiveUntil: '',
    };
  }
  const prov = doc.provisions[provisionIndex] || doc.provisions[0];
  return {
    documentId: doc.id,
    documentTitle: doc.title,
    section: prov?.section || 'Section 1',
    page: prov?.page || 1,
    text: prov?.text || '',
    jurisdiction: doc.jurisdiction === 'Unknown' ? '' : doc.jurisdiction,
    publicationDate: toIsoDateOrNull(doc.publicationDate) || '',
    commencementDate: toIsoDateOrNull(doc.commencementDate) || '',
    effectiveFrom: toIsoDateOrNull(prov?.effectiveFrom) || '',
    effectiveUntil: toIsoDateOrNull(prov?.effectiveUntil) || '',
  };
}

export const ComparisonViewer: React.FC<ComparisonViewerProps> = ({
  documents = [],
  sampleDocuments = [],
  findings,
  sampleFindings = [],
  selectedFindingId: controlledFindingId,
  onSelectFindingId,
  onAddFinding,
  onAddDocument,
  onUpdateFindingStatus,
  mode = 'comparison',
  onOpenInComparison,
}) => {
  const [showSamples, setShowSamples] = useState<boolean>(false);
  const selectableDocuments = showSamples
    ? [...documents, ...sampleDocuments]
    : documents;
  const visibleFindings = showSamples ? [...findings, ...sampleFindings] : findings;

  const [selectedFilter, setSelectedFilter] = useState<string>('ALL');
  const [internalFindingId, setInternalFindingId] = useState<string>(
    visibleFindings[0]?.id || ''
  );
  const selectedFindingId = controlledFindingId || internalFindingId;
  const setSelectedFindingId = (id: string) => {
    if (onSelectFindingId) {
      onSelectFindingId(id);
    } else {
      setInternalFindingId(id);
    }
  };

  const [noteInput, setNoteInput] = useState<string>('');
  const [asOfDate, setAsOfDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [provA, setProvA] = useState<ProvisionDraft>(() =>
    buildDraftFromDocument(documents[0], 0)
  );
  const [provB, setProvB] = useState<ProvisionDraft>(() =>
    buildDraftFromDocument(documents[1] || documents[0], documents[1] ? 0 : 1)
  );
  const [isComparing, setIsComparing] = useState<boolean>(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [loadingChunksFor, setLoadingChunksFor] = useState<'A' | 'B' | null>(
    null
  );

  const [activeViewMode, setActiveViewMode] = useState<'comparison' | 'findings'>(
    mode
  );

  useEffect(() => {
    setActiveViewMode(mode);
  }, [mode]);

  useEffect(() => {
    if (selectableDocuments.length === 0) return;
    setProvA((prev) =>
      prev.text.trim() ? prev : buildDraftFromDocument(selectableDocuments[0], 0)
    );
    setProvB((prev) =>
      prev.text.trim()
        ? prev
        : buildDraftFromDocument(
            selectableDocuments[1] || selectableDocuments[0],
            selectableDocuments[1] ? 0 : 1
          )
    );
  }, [selectableDocuments.length]);

  const filteredFindings = visibleFindings.filter((f) => {
    if (selectedFilter === 'ALL') return true;
    return f.outputLabel === selectedFilter;
  });

  const activeFinding =
    visibleFindings.find((f) => f.id === selectedFindingId) ||
    filteredFindings[0] ||
    visibleFindings[0];

  useEffect(() => {
    setNoteInput(activeFinding?.reviewerNotes || '');
  }, [activeFinding?.id, activeFinding?.reviewerNotes]);

  const handleSelectSourceDocument = async (
    slot: 'A' | 'B',
    docId: string
  ) => {
    const doc = selectableDocuments.find((item) => item.id === docId);
    if (!doc) return;
    const setter = slot === 'A' ? setProvA : setProvB;
    setter(buildDraftFromDocument(doc, 0));
    setCompareError(null);

    if (doc.type === 'Uploaded PDF' && doc.provisions.length === 0) {
      setLoadingChunksFor(slot);
      try {
        const { items } = await stasisApi.getDocumentChunks(doc.id);
        const hydrated: LegalDocument = {
          ...doc,
          provisions: items.map((chunk) => ({
            id: chunk.id,
            docId: doc.id,
            section: chunk.section_reference || 'Unlabeled page',
            title: chunk.section_reference || 'Extracted passage',
            page: chunk.page_number,
            text: chunk.content,
            effectiveFrom: '',
            effectiveUntil: null,
            status: 'Unknown',
          })),
        };
        onAddDocument?.(hydrated);
        setter(buildDraftFromDocument(hydrated, 0));
      } catch (err) {
        setCompareError(
          err instanceof Error
            ? err.message
            : 'Could not load indexed chunks for the selected document.'
        );
      } finally {
        setLoadingChunksFor(null);
      }
    }
  };

  const handleSelectSourcePassage = (
    slot: 'A' | 'B',
    docId: string,
    provisionId: string
  ) => {
    const doc = selectableDocuments.find((item) => item.id === docId);
    const provIndex =
      doc?.provisions.findIndex((p) => p.id === provisionId) ?? 0;
    if (!doc) return;
    const setter = slot === 'A' ? setProvA : setProvB;
    setter(buildDraftFromDocument(doc, Math.max(0, provIndex)));
  };

  const handleRunLiveComparison = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!provA.text.trim() || !provB.text.trim()) {
      setCompareError(
        'Provide text for both Provision A and Provision B before running live comparison.'
      );
      return;
    }

    setIsComparing(true);
    setCompareError(null);
    try {
      const result = await stasisApi.compareFindings({
        asOfDate,
        provisionA: {
          documentId: provA.documentId.trim() || 'CUSTOM-A',
          documentTitle: provA.documentTitle.trim() || 'Provision A',
          section: provA.section.trim() || 'Section 1',
          page: Math.max(1, provA.page || 1),
          text: provA.text.trim(),
          jurisdiction: provA.jurisdiction.trim() || null,
          publicationDate: toIsoDateOrNull(provA.publicationDate),
          commencementDate: toIsoDateOrNull(provA.commencementDate),
          effectiveFrom: toIsoDateOrNull(provA.effectiveFrom),
          effectiveUntil: toIsoDateOrNull(provA.effectiveUntil),
        },
        provisionB: {
          documentId: provB.documentId.trim() || 'CUSTOM-B',
          documentTitle: provB.documentTitle.trim() || 'Provision B',
          section: provB.section.trim() || 'Section 1',
          page: Math.max(1, provB.page || 1),
          text: provB.text.trim(),
          jurisdiction: provB.jurisdiction.trim() || null,
          publicationDate: toIsoDateOrNull(provB.publicationDate),
          commencementDate: toIsoDateOrNull(provB.commencementDate),
          effectiveFrom: toIsoDateOrNull(provB.effectiveFrom),
          effectiveUntil: toIsoDateOrNull(provB.effectiveUntil),
        },
      });

      const liveFinding: LegalFinding = {
        id: `LIVE-${Date.now().toString().slice(-5)}`,
        pairId: 'Live /api/v1/findings/compare',
        outputLabel: result.outputLabel,
        semanticLayer: result.semanticRelationship,
        legalLayer: result.legalRelationship,
        applicabilityLayer: {
          sameSubject: true,
          sameJurisdiction: Boolean(
            result.temporalApplicability.sameJurisdiction
          ),
          overlappingEffectivePeriod: Boolean(
            result.temporalApplicability.effectivePeriodsOverlap
          ),
          jurisdictionDetails:
            result.temporalApplicability.sameJurisdiction === null
              ? 'Jurisdiction unresolved (missing value)'
              : result.temporalApplicability.sameJurisdiction
                ? 'Same jurisdiction established'
                : 'Jurisdictions differ',
          temporalDetails: result.temporalApplicability.explanation,
        },
        documentA: {
          docId: result.sources[0]?.documentId || provA.documentId,
          title: result.sources[0]?.documentTitle || provA.documentTitle,
          section: result.sources[0]?.section || provA.section,
          page: result.sources[0]?.page || provA.page,
          passage: provA.text.trim(),
          effectiveDate: provA.effectiveFrom
            ? `[${provA.effectiveFrom}, ${provA.effectiveUntil || '∞'})`
            : 'Dates unspecified',
        },
        documentB: {
          docId: result.sources[1]?.documentId || provB.documentId,
          title: result.sources[1]?.documentTitle || provB.documentTitle,
          section: result.sources[1]?.section || provB.section,
          page: result.sources[1]?.page || provB.page,
          passage: provB.text.trim(),
          effectiveDate: provB.effectiveFrom
            ? `[${provB.effectiveFrom}, ${provB.effectiveUntil || '∞'})`
            : 'Dates unspecified',
        },
        explanation: result.explanation,
        uncertaintyNote: result.uncertaintyNote,
        reviewStatus: 'Pending Review',
      };

      onAddFinding?.(liveFinding);
      setSelectedFilter('ALL');
      setSelectedFindingId(liveFinding.id);
    } catch (err) {
      setCompareError(
        err instanceof Error
          ? err.message
          : 'Live provision comparison request failed.'
      );
    } finally {
      setIsComparing(false);
    }
  };

  const getStatusColor = (label: LegalFinding['outputLabel']) => {
    switch (label) {
      case 'Potential contradiction detected':
        return 'text-[var(--text-alert)]';
      case 'Possible contradiction; legal context required':
        return 'text-[var(--text-secondary)]';
      case 'No contradiction established':
        return 'text-[var(--text-metadata)]';
      case 'Insufficient evidence':
        return 'text-[var(--text-muted)]';
    }
  };

  const getStatusIcon = (label: LegalFinding['outputLabel']) => {
    switch (label) {
      case 'Potential contradiction detected':
        return (
          <ShieldWarning
            size={16}
            className="text-[var(--text-alert)] shrink-0"
          />
        );
      case 'Possible contradiction; legal context required':
        return (
          <Warning
            size={16}
            className="text-[var(--text-secondary)] shrink-0"
          />
        );
      case 'No contradiction established':
        return (
          <CheckCircle
            size={16}
            className="text-[var(--text-metadata)] shrink-0"
          />
        );
      case 'Insufficient evidence':
        return (
          <Question size={16} className="text-[var(--text-muted)] shrink-0" />
        );
    }
  };

  const renderProvisionSlot = (
    slot: 'A' | 'B',
    draft: ProvisionDraft,
    setDraft: React.Dispatch<React.SetStateAction<ProvisionDraft>>
  ) => {
    const selectedDoc = selectableDocuments.find((d) => d.id === draft.documentId);
    return (
      <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-2xl space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="caption-3 font-mono text-[var(--text-metadata)]">
            PROVISION {slot}
          </span>
          {loadingChunksFor === slot && (
            <span className="caption-4 font-mono text-[var(--text-muted)]">
              Loading chunks...
            </span>
          )}
        </div>

        {selectableDocuments.length > 0 && (
          <div className="space-y-2">
            <select
              value={selectedDoc?.id || ''}
              onChange={(e) => void handleSelectSourceDocument(slot, e.target.value)}
              aria-label={`Select document for Provision ${slot}`}
              className="w-full py-1.5 px-2.5 caption-3 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)]"
            >
              <option value="">Custom text</option>
              {selectableDocuments.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.type === 'Uploaded PDF'
                    ? doc.title
                    : `${doc.title} (Sample)`}
                </option>
              ))}
            </select>

            {selectedDoc && selectedDoc.provisions.length > 0 && (
              <select
                value={
                  selectedDoc.provisions.find((p) => p.text === draft.text)?.id ||
                  ''
                }
                onChange={(e) =>
                  handleSelectSourcePassage(slot, selectedDoc.id, e.target.value)
                }
                aria-label={`Select passage for Provision ${slot}`}
                className="w-full py-1.5 px-2.5 caption-3 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)]"
              >
                {selectedDoc.provisions.map((prov) => (
                  <option key={prov.id} value={prov.id}>
                    {prov.section} (p. {prov.page})
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          <input
            type="text"
            value={draft.section}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, section: e.target.value }))
            }
            placeholder="Section"
            aria-label={`Provision ${slot} section`}
            className="py-1.5 px-2.5 caption-3 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)]"
          />
          <input
            type="text"
            value={draft.jurisdiction}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, jurisdiction: e.target.value }))
            }
            placeholder="Jurisdiction"
            aria-label={`Provision ${slot} jurisdiction`}
            className="py-1.5 px-2.5 caption-3 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)]"
          />
          <input
            type="date"
            value={draft.effectiveFrom}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, effectiveFrom: e.target.value }))
            }
            aria-label={`Provision ${slot} effective from date`}
            className="py-1.5 px-2 caption-3 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)]"
          />
        </div>

        <textarea
          rows={4}
          value={draft.text}
          onChange={(e) =>
            setDraft((prev) => ({ ...prev, text: e.target.value }))
          }
          placeholder={`Enter or select Provision ${slot} text...`}
          aria-label={`Provision ${slot} passage text`}
          className="w-full p-3 caption-2 font-mono leading-relaxed bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)]"
        />
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Filter Bar */}
      <div className="flex flex-col gap-3 pb-4 border-b border-[var(--border-subtle)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="heading-4 text-[var(--text-primary)]">
              {activeViewMode === 'findings' ? 'Findings' : 'Comparison'}
            </h1>
            <p className="body-6 text-[var(--text-secondary)] mt-0.5">
              Compare two provisions by semantic link, legal authority, and effective date.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setShowSamples((prev) => !prev)}
              className={`button-xsm py-1.5 px-2.5 rounded-lg border cursor-pointer ${
                showSamples
                  ? 'bg-[var(--surface-card-elevated)] border-[var(--border-sand)] text-[var(--text-primary)]'
                  : 'bg-[var(--surface-card)] border-[var(--border-card)] text-[var(--text-secondary)]'
              }`}
            >
              {showSamples
                ? 'Hide sample comparisons'
                : `Sample pairs (${sampleFindings.length})`}
            </button>
            <div className="flex items-center gap-1 p-1 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg">
              <button
                type="button"
                onClick={() => setActiveViewMode('comparison')}
                className={`button-xsm py-1 px-2.5 rounded-md cursor-pointer ${
                  activeViewMode === 'comparison'
                    ? 'bg-[var(--action-primary)] text-[var(--text-on-dark)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Compare
              </button>
              <button
                type="button"
                onClick={() => setActiveViewMode('findings')}
                className={`button-xsm py-1 px-2.5 rounded-md cursor-pointer ${
                  activeViewMode === 'findings'
                    ? 'bg-[var(--action-primary)] text-[var(--text-on-dark)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Findings ({visibleFindings.length})
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg w-fit">
          {[
            { id: 'ALL', label: `All (${visibleFindings.length})` },
            {
              id: 'Potential contradiction detected',
              label: 'Contradiction',
            },
            {
              id: 'Possible contradiction; legal context required',
              label: 'Context required',
            },
            {
              id: 'No contradiction established',
              label: 'Aligned',
            },
            { id: 'Insufficient evidence', label: 'Insufficient evidence' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSelectedFilter(tab.id);
                const firstMatch = visibleFindings.find(
                  (f) => tab.id === 'ALL' || f.outputLabel === tab.id
                );
                if (firstMatch) setSelectedFindingId(firstMatch.id);
              }}
              className={`button-xsm py-1.5 px-2.5 rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                selectedFilter === tab.id
                  ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border border-[var(--border-sand)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-card-inset)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Provision Comparison Form */}
      {activeViewMode === 'comparison' && (
        <form
          onSubmit={handleRunLiveComparison}
          className="p-5 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
            <h2 className="title-3 text-[var(--text-primary)]">
              Compare provisions
            </h2>
            <div className="flex items-center gap-2">
              <label
                htmlFor="compare-as-of-date"
                className="caption-4 font-mono text-[var(--text-secondary)]"
              >
                As of
              </label>
              <input
                id="compare-as-of-date"
                type="date"
                value={asOfDate}
                onChange={(e) => setAsOfDate(e.target.value)}
                className="py-1.5 px-2.5 caption-3 bg-[var(--surface-card-inset)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)]"
              />
              <button
                type="submit"
                disabled={isComparing}
                className="button-xsm py-2 px-3.5 text-[var(--text-on-dark)] bg-[var(--action-primary)] hover:bg-[var(--surface-forest-elevated)] disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {isComparing ? 'Comparing...' : 'Compare'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {renderProvisionSlot('A', provA, setProvA)}
            {renderProvisionSlot('B', provB, setProvB)}
          </div>

          {compareError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[var(--surface-card-inset)] border border-[var(--border-sand)] flex items-center gap-2 caption-2 text-[var(--text-alert)]"
            >
              <WarningCircle size={16} className="shrink-0" />
              <span>{compareError}</span>
            </div>
          )}
        </form>
      )}

      {isComparing && <WorkspaceSkeleton variant="comparison" />}

      {!isComparing && filteredFindings.length === 0 ? (
        <WorkspaceEmptyState
          title={
            visibleFindings.length === 0
              ? 'No live comparisons run yet'
              : 'No findings match the selected verdict label'
          }
          description={
            visibleFindings.length === 0
              ? 'Select passages above and click Compare to run a semantic and legal comparison, or preview illustrative sample comparisons.'
              : 'Run a live comparison above or reset the verdict filter.'
          }
          actionLabel={
            visibleFindings.length === 0
              ? 'Preview sample comparisons'
              : 'Reset verdict filter'
          }
          onAction={() => {
            if (visibleFindings.length === 0) {
              setShowSamples(true);
            } else {
              setSelectedFilter('ALL');
            }
          }}
        />
      ) : !isComparing && activeViewMode === 'findings' ? (
        <div className="space-y-4">
          {filteredFindings.map((item) => {
            const verA = getDocumentVersionById(item.documentA.docId);
            const verB = getDocumentVersionById(item.documentB.docId);
            const isLive = item.id.startsWith('LIVE-');
            return (
              <div
                key={item.id}
                className="p-5 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 caption-4 font-mono text-[var(--text-metadata)]">
                      <span>{item.id}</span>
                      <span>·</span>
                      <span>{isLive ? 'Live comparison' : 'Sample'}</span>
                      <span>·</span>
                      <span>{item.semanticLayer}</span>
                      <span>·</span>
                      <span>{item.legalLayer}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {getStatusIcon(item.outputLabel)}
                      <h2
                        className={`title-1 ${getStatusColor(item.outputLabel)}`}
                      >
                        {item.outputLabel}
                      </h2>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <span className="caption-3 font-mono text-[var(--text-secondary)]">
                      Review status: {item.reviewStatus}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFindingId(item.id);
                        setActiveViewMode('comparison');
                        onOpenInComparison?.(item.id);
                      }}
                      className="button-xsm py-1.5 px-3 text-[var(--text-on-dark)] bg-[var(--action-primary)] hover:bg-[var(--surface-forest-elevated)] rounded-lg flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Inspect side by side</span>
                      <ArrowRight size={14} weight="bold" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-2">
                    <div className="caption-3 font-mono text-[var(--text-metadata)]">
                      {item.documentA.docId} · {item.documentA.title} ·{' '}
                      {verA.version} · {item.documentA.section} · Page{' '}
                      {item.documentA.page}
                    </div>
                    <p className="caption-2 font-mono text-[var(--text-secondary)]">
                      &ldquo;{item.documentA.passage}&rdquo;
                    </p>
                  </div>

                  <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-sand)] rounded-lg space-y-2">
                    <div className="caption-3 font-mono text-[var(--text-metadata)]">
                      {item.documentB.docId} · {item.documentB.title} ·{' '}
                      {verB.version} · {item.documentB.section} · Page{' '}
                      {item.documentB.page}
                    </div>
                    <p className="caption-2 font-mono text-[var(--text-secondary)]">
                      &ldquo;{item.documentB.passage}&rdquo;
                    </p>
                  </div>
                </div>

                <p className="body-6 text-[var(--text-secondary)]">
                  <strong className="text-[var(--text-primary)]">
                    Reasoning and provenance explanation:
                  </strong>{' '}
                  {item.explanation}
                </p>
              </div>
            );
          })}
        </div>
      ) : (
        !isComparing && (
          <>
            {/* Finding Selector Strip */}
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
              {filteredFindings.map((item) => {
                const isSelected = item.id === activeFinding?.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedFindingId(item.id)}
                    className={`text-left p-3.5 rounded-xl border cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[var(--surface-card-elevated)] border-[var(--accent-gold)]'
                        : 'bg-[var(--surface-card)] border-[var(--border-card)] hover:border-[var(--accent-gold)]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 caption-4 font-mono text-[var(--text-secondary)] mb-1.5">
                      <span>{item.id}</span>
                      <span>{item.legalLayer}</span>
                    </div>
                    <div className="flex items-start gap-2 mb-1.5">
                      {getStatusIcon(item.outputLabel)}
                      <span
                        className={`caption-3 ${getStatusColor(
                          item.outputLabel
                        )}`}
                      >
                        {item.outputLabel}
                      </span>
                    </div>
                    <div className="caption-4 text-[var(--text-secondary)] truncate">
                      {item.documentA.section} vs {item.documentB.section}
                    </div>
                  </button>
                );
              })}
            </div>

            {activeFinding &&
              (() => {
                const verA = getDocumentVersionById(
                  activeFinding.documentA.docId
                );
                const verB = getDocumentVersionById(
                  activeFinding.documentB.docId
                );
                const isLive = activeFinding.id.startsWith('LIVE-');
                return (
                  <div className="space-y-4">
                    <div className="p-5 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl space-y-5">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 caption-4 font-mono text-[var(--text-metadata)]">
                            <span>{activeFinding.id}</span>
                            <span aria-hidden="true">·</span>
                            <span>{isLive ? 'Live comparison' : 'Sample'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{activeFinding.reviewStatus}</span>
                          </div>
                          <div className="flex items-center gap-2 mt-1">
                            {getStatusIcon(activeFinding.outputLabel)}
                            <h2
                              className={`title-1 ${getStatusColor(
                                activeFinding.outputLabel
                              )}`}
                            >
                              {activeFinding.outputLabel}
                            </h2>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <input
                            id="comparison-reviewer-note"
                            type="text"
                            value={noteInput}
                            onChange={(e) => setNoteInput(e.target.value)}
                            placeholder="Optional reviewer note (session-only)..."
                            aria-label="Reviewer note"
                            className="w-full py-1.5 px-2.5 caption-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            {(
                              [
                                { value: 'Verified Correct', label: 'Verified' },
                                { value: 'Flagged Incorrect', label: 'Flag incorrect' },
                                { value: 'Needs Legal Counsel', label: 'Needs counsel' },
                                { value: 'Insufficient Evidence Confirmed', label: 'Insufficient evidence' },
                              ] as const
                            ).map((option) => (
                              <button
                                key={option.value}
                                type="button"
                                onClick={() =>
                                  onUpdateFindingStatus(
                                    activeFinding.id,
                                    option.value,
                                    noteInput.trim() ||
                                      activeFinding.reviewerNotes
                                  )
                                }
                                className={`button-xsm py-1.5 px-2.5 rounded-lg border whitespace-nowrap shrink-0 cursor-pointer ${
                                  activeFinding.reviewStatus === option.value
                                    ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border-[var(--action-primary)]'
                                    : 'bg-[var(--surface-card-inset)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-sand)]/40'
                                }`}
                              >
                                {option.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Layer Analysis */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="p-3.5 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-1">
                          <div className="caption-4 font-mono text-[var(--text-metadata)]">
                            Semantic relationship
                          </div>
                          <div className="title-4 text-[var(--text-primary)] capitalize">
                            {activeFinding.semanticLayer}
                          </div>
                        </div>

                        <div className="p-3.5 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-1">
                          <div className="caption-4 font-mono text-[var(--text-metadata)]">
                            Legal relationship
                          </div>
                          <div className="title-4 text-[var(--text-secondary)] capitalize">
                            {activeFinding.legalLayer === 'none'
                              ? 'None established'
                              : activeFinding.legalLayer}
                          </div>
                        </div>

                        <div className="p-3.5 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-1">
                          <div className="caption-4 font-mono text-[var(--text-metadata)]">
                            Applicability
                          </div>
                          <div className="caption-3 font-mono text-[var(--text-primary)]">
                            Jurisdiction:{' '}
                            {activeFinding.applicabilityLayer.sameJurisdiction
                              ? 'Same'
                              : 'Differ / Unresolved'}{' '}
                            · Concurrent:{' '}
                            {activeFinding.applicabilityLayer
                              .overlappingEffectivePeriod
                              ? 'Yes'
                              : 'No / Unresolved'}
                          </div>
                          <p className="caption-4 text-[var(--text-secondary)]">
                            {activeFinding.applicabilityLayer.temporalDetails}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Side-by-Side Passages */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                      <div className="flex flex-col justify-between p-5 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl space-y-3">
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                            <div className="flex items-center gap-2">
                              <FileText
                                size={16}
                                className="text-[var(--text-metadata)] shrink-0"
                              />
                              <span className="caption-3 font-mono text-[var(--text-metadata)]">
                                INSTRUMENT A · {activeFinding.documentA.docId} ·{' '}
                                {verA.version}
                              </span>
                            </div>
                            <span className="caption-3 font-mono text-[var(--text-secondary)]">
                              {activeFinding.documentA.section} · Page{' '}
                              {activeFinding.documentA.page}
                            </span>
                          </div>
                          <h3 className="title-2 text-[var(--text-primary)]">
                            {activeFinding.documentA.title}
                          </h3>
                          <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg font-mono caption-2 text-[var(--text-secondary)]">
                            &ldquo;{activeFinding.documentA.passage}&rdquo;
                          </div>
                        </div>

                        <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 caption-4 font-mono text-[var(--text-secondary)]">
                          <span>
                            Effective window:{' '}
                            <strong className="text-[var(--text-primary)]">
                              {activeFinding.documentA.effectiveDate}
                            </strong>
                          </span>
                          <span className="text-[var(--text-metadata)]">
                            {verA.verified
                              ? 'Illustrative sample'
                              : 'Supplied text comparison'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col justify-between p-5 bg-[var(--surface-card)] border border-[var(--border-sand)] rounded-xl space-y-3">
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                            <div className="flex items-center gap-2">
                              <Scales
                                size={16}
                                className="text-[var(--text-metadata)] shrink-0"
                              />
                              <span className="caption-3 font-mono text-[var(--text-metadata)]">
                                INSTRUMENT B · {activeFinding.documentB.docId} ·{' '}
                                {verB.version}
                              </span>
                            </div>
                            <span className="caption-3 font-mono text-[var(--text-secondary)]">
                              {activeFinding.documentB.section} · Page{' '}
                              {activeFinding.documentB.page}
                            </span>
                          </div>
                          <h3 className="title-2 text-[var(--text-primary)]">
                            {activeFinding.documentB.title}
                          </h3>
                          <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-sand)] rounded-lg font-mono caption-2 text-[var(--text-secondary)]">
                            &ldquo;{activeFinding.documentB.passage}&rdquo;
                          </div>
                        </div>

                        <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 caption-4 font-mono text-[var(--text-secondary)]">
                          <span>
                            Effective window:{' '}
                            <strong className="text-[var(--text-primary)]">
                              {activeFinding.documentB.effectiveDate}
                            </strong>
                          </span>
                          <span className="text-[var(--text-metadata)]">
                            {verB.verified
                              ? 'Illustrative sample'
                              : 'Supplied text comparison'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="p-5 bg-[var(--surface-card-elevated)] border border-[var(--border-sand)]/30 rounded-xl space-y-2">
                      <div className="caption-4 font-mono text-[var(--text-secondary)]">
                        Assessment
                      </div>
                      <p className="body-6 text-[var(--text-primary)]">
                        {activeFinding.explanation}
                      </p>
                      <div className="pt-3 border-t border-[var(--border-sand)]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2 caption-2 text-[var(--text-secondary)]">
                        <span>
                          <strong className="text-[var(--text-primary)]">
                            Uncertainty and verification note:
                          </strong>{' '}
                          {activeFinding.uncertaintyNote}
                        </span>
                        {activeFinding.reviewerNotes && (
                          <span className="text-[var(--text-secondary)] font-mono">
                            Human annotation: {activeFinding.reviewerNotes}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}
          </>
        )
      )}
    </div>
  );
};
