import React, { useEffect, useRef, useState } from 'react';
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
import { gsap, useGSAP } from '../animations/gsap/gsapConfig';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { DecryptedText, SpotlightSurface } from './effects/ReactBitsEffects';
import {
  WorkspaceEmptyState,
  WorkspaceSkeleton,
  getDocumentVersionById,
} from './shared/WorkspaceStates';
import { stasisApi, toIsoDateOrNull } from '../lib/api';

interface ComparisonViewerProps {
  documents?: LegalDocument[];
  findings: LegalFinding[];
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
  findings,
  selectedFindingId: controlledFindingId,
  onSelectFindingId,
  onAddFinding,
  onAddDocument,
  onUpdateFindingStatus,
  mode = 'comparison',
  onOpenInComparison,
}) => {
  const [selectedFilter, setSelectedFilter] = useState<string>('ALL');
  const [internalFindingId, setInternalFindingId] = useState<string>(
    findings[0]?.id || 'FND-001'
  );
  const selectedFindingId = controlledFindingId ?? internalFindingId;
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

  const prefersReducedMotion = useReducedMotion();
  const detailContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (documents.length === 0) return;
    setProvA((prev) =>
      prev.text.trim() ? prev : buildDraftFromDocument(documents[0], 0)
    );
    setProvB((prev) =>
      prev.text.trim()
        ? prev
        : buildDraftFromDocument(
            documents[1] || documents[0],
            documents[1] ? 0 : 1
          )
    );
  }, [documents]);

  useGSAP(
    () => {
      if (prefersReducedMotion || !detailContainerRef.current) return;
      gsap.fromTo(
        detailContainerRef.current,
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: 0.5,
          clearProps: 'transform',
        }
      );
    },
    {
      dependencies: [selectedFindingId, mode, prefersReducedMotion],
    }
  );

  const filteredFindings = findings.filter((f) => {
    if (selectedFilter === 'ALL') return true;
    return f.outputLabel === selectedFilter;
  });

  const activeFinding =
    findings.find((f) => f.id === selectedFindingId) ||
    filteredFindings[0] ||
    findings[0];

  useEffect(() => {
    setNoteInput(activeFinding?.reviewerNotes || '');
  }, [activeFinding?.id, activeFinding?.reviewerNotes]);

  const handleSelectSourceDocument = async (
    slot: 'A' | 'B',
    docId: string
  ) => {
    const doc = documents.find((item) => item.id === docId);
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
    const doc = documents.find((item) => item.id === docId);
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
        return 'text-[var(--action-primary)]';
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
            className="text-[var(--action-primary)] shrink-0"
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
    const selectedDoc = documents.find((d) => d.id === draft.documentId);
    return (
      <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-2xl space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="caption-3 font-mono text-[var(--action-primary)]">
            PROVISION {slot}
          </span>
          {loadingChunksFor === slot && (
            <span className="caption-4 font-mono text-[var(--text-muted)]">
              Loading chunks...
            </span>
          )}
        </div>

        {documents.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={selectedDoc?.id || ''}
              onChange={(e) => void handleSelectSourceDocument(slot, e.target.value)}
              aria-label={`Select document for Provision ${slot}`}
              className="py-1.5 px-2.5 caption-3 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)]"
            >
              <option value="">Custom text</option>
              {documents.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title} ({doc.type})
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
                className="py-1.5 px-2.5 caption-3 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)]"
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
          rows={3}
          value={draft.text}
          onChange={(e) =>
            setDraft((prev) => ({ ...prev, text: e.target.value }))
          }
          placeholder={`Enter or select Provision ${slot} text...`}
          aria-label={`Provision ${slot} passage text`}
          className="w-full p-2.5 caption-2 font-mono bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)]"
        />
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div>
          <div className="caption-3 font-mono text-[var(--text-metadata)] mb-1">
            {mode === 'findings'
              ? 'FINDINGS EXPLORER · SESSION FINDINGS & ILLUSTRATIVE SAMPLES (PERSISTENT GET /FINDINGS/ IS HTTP 501)'
              : 'LIVE PROVISION COMPARISON · POST /API/V1/FINDINGS/COMPARE'}
          </div>
          <h1 className="heading-4 text-[var(--text-primary)]">
            {mode === 'findings'
              ? 'Evidence-backed relationship findings explorer.'
              : 'Side-by-side document comparison and contradiction engine.'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl">
          {[
            { id: 'ALL', label: `All findings (${findings.length})` },
            {
              id: 'Potential contradiction detected',
              label: 'Potential contradiction detected',
            },
            {
              id: 'Possible contradiction; legal context required',
              label: 'Possible contradiction; legal context required',
            },
            {
              id: 'No contradiction established',
              label: 'No contradiction established',
            },
            { id: 'Insufficient evidence', label: 'Insufficient evidence' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSelectedFilter(tab.id);
                const firstMatch = findings.find(
                  (f) => tab.id === 'ALL' || f.outputLabel === tab.id
                );
                if (firstMatch) setSelectedFindingId(firstMatch.id);
              }}
              className={`button-xsm py-2 px-3 rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
                selectedFilter === tab.id
                  ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border border-[var(--border-sand)]/35'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-card-inset)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Live Provision Comparison Form (in comparison mode) */}
      {mode === 'comparison' && (
        <form
          onSubmit={handleRunLiveComparison}
          className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
            <div>
              <div className="caption-3 font-mono text-[var(--action-primary)]">
                LIVE OLLAMA COMPARISON · POST /API/V1/FINDINGS/COMPARE
              </div>
              <h2 className="title-2 text-[var(--text-primary)] mt-0.5">
                Compare two provisions against an as-of date
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <label
                htmlFor="compare-as-of-date"
                className="caption-3 font-mono text-[var(--text-secondary)]"
              >
                As-of date:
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
                className="button-sm py-2 px-4 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {isComparing ? 'Comparing...' : 'Run live comparison'}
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
              className="p-3 rounded-xl bg-[var(--surface-card-inset)] border border-[var(--border-card)] flex items-center gap-2 caption-2 text-[var(--action-primary)]"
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
          title="No findings match the selected verdict label"
          description="Run a live comparison above or reset the verdict filter to view available findings."
          actionLabel="Reset verdict filter"
          onAction={() => setSelectedFilter('ALL')}
        />
      ) : !isComparing && mode === 'findings' ? (
        <div ref={detailContainerRef} className="space-y-4">
          {filteredFindings.map((item) => {
            const verA = getDocumentVersionById(item.documentA.docId);
            const verB = getDocumentVersionById(item.documentB.docId);
            const isLive = item.id.startsWith('LIVE-');
            return (
              <div
                key={item.id}
                className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 caption-3 font-mono text-[var(--text-metadata)]">
                      <DecryptedText text={`${item.id} · ${item.pairId}`} />
                      <span>·</span>
                      <span>
                        {isLive
                          ? 'Live backend comparison (session)'
                          : 'Illustrative static sample'}
                      </span>
                      <span>·</span>
                      <span>Semantic: {item.semanticLayer}</span>
                      <span>·</span>
                      <span>Legal link: {item.legalLayer}</span>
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
                    {onOpenInComparison && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedFindingId(item.id);
                          onOpenInComparison(item.id);
                        }}
                        className="button-xsm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>Compare passages side by side</span>
                        <ArrowRight size={14} weight="bold" />
                      </button>
                    )}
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

                  <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--action-primary)]/60 rounded-lg space-y-2">
                    <div className="caption-3 font-mono text-[var(--action-primary)]">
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
                  <SpotlightSurface
                    key={item.id}
                    as="button"
                    type="button"
                    onClick={() => setSelectedFindingId(item.id)}
                    className={`text-left p-4 rounded-xl border active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
                      isSelected
                        ? 'bg-[var(--surface-card-elevated)] border-[var(--action-primary)]'
                        : 'bg-[var(--surface-card)] border-[var(--border-card)] hover:border-[var(--border-sand)]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 caption-4 font-mono text-[var(--text-secondary)] mb-2">
                      <DecryptedText text={`${item.id}`} />
                      <span>{item.legalLayer}</span>
                    </div>
                    <div className="flex items-start gap-2 mb-2">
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
                  </SpotlightSurface>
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
                  <div ref={detailContainerRef} className="space-y-6">
                    <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-6">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 caption-3 font-mono text-[var(--text-metadata)]">
                            <DecryptedText text={activeFinding.id} />
                            <span aria-hidden="true">·</span>
                            <span>
                              {isLive
                                ? 'Live backend comparison (session-only)'
                                : `Illustrative sample (${activeFinding.pairId})`}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Review status: {activeFinding.reviewStatus}
                            </span>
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
                                'Verified Correct',
                                'Flagged Incorrect',
                                'Needs Legal Counsel',
                                'Insufficient Evidence Confirmed',
                              ] as const
                            ).map((status) => (
                              <button
                                key={status}
                                type="button"
                                onClick={() =>
                                  onUpdateFindingStatus(
                                    activeFinding.id,
                                    status,
                                    noteInput.trim() ||
                                      activeFinding.reviewerNotes
                                  )
                                }
                                className={`button-xsm py-2 px-3 rounded-lg border active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
                                  activeFinding.reviewStatus === status
                                    ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border-[var(--action-primary)]'
                                    : 'bg-[var(--surface-card-inset)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-sand)]/40'
                                }`}
                              >
                                Mark: {status}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Three Layer Matrix */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-2">
                          <div className="caption-3 font-mono text-[var(--text-metadata)]">
                            Layer 1 · Semantic relationship
                          </div>
                          <div className="title-4 text-[var(--text-primary)] capitalize">
                            {activeFinding.semanticLayer}
                          </div>
                          <p className="caption-2 text-[var(--text-secondary)]">
                            Evaluates whether textual obligations, thresholds,
                            or rules express conflicting requirements.
                          </p>
                        </div>

                        <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-2">
                          <div className="caption-3 font-mono text-[var(--text-metadata)]">
                            Layer 2 · Legal relationship
                          </div>
                          <div className="title-4 text-[var(--text-secondary)] capitalize">
                            {activeFinding.legalLayer === 'none'
                              ? 'No reconciling link found'
                              : activeFinding.legalLayer}
                          </div>
                          <p className="caption-2 text-[var(--text-secondary)]">
                            Checks whether one provision amends, supersedes,
                            repeals, or carves out an exception to the other.
                          </p>
                        </div>

                        <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-2">
                          <div className="caption-3 font-mono text-[var(--text-metadata)]">
                            Layer 3 · Temporal & jurisdictional applicability
                          </div>
                          <div className="caption-3 font-mono text-[var(--text-primary)]">
                            Same jurisdiction:{' '}
                            {activeFinding.applicabilityLayer.sameJurisdiction
                              ? 'Yes'
                              : 'No/Unresolved'}{' '}
                            · Concurrent:{' '}
                            {activeFinding.applicabilityLayer
                              .overlappingEffectivePeriod
                              ? 'Yes'
                              : 'No/Unresolved'}
                          </div>
                          <p className="caption-2 text-[var(--text-secondary)]">
                            {activeFinding.applicabilityLayer.temporalDetails}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Side-by-Side Passages */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
                      <div className="flex flex-col justify-between p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4">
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
                              ? 'Reference record'
                              : 'Supplied text comparison'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col justify-between p-6 bg-[var(--surface-card)] border border-[var(--action-primary)]/60 rounded-3xl space-y-4">
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                            <div className="flex items-center gap-2">
                              <Scales
                                size={16}
                                className="text-[var(--action-primary)] shrink-0"
                              />
                              <span className="caption-3 font-mono text-[var(--action-primary)]">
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
                          <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--action-primary)]/60 rounded-lg font-mono caption-2 text-[var(--text-secondary)]">
                            &ldquo;{activeFinding.documentB.passage}&rdquo;
                          </div>
                        </div>

                        <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 caption-4 font-mono text-[var(--text-secondary)]">
                          <span>
                            Effective window:{' '}
                            <strong className="text-[var(--action-primary)]">
                              {activeFinding.documentB.effectiveDate}
                            </strong>
                          </span>
                          <span className="text-[var(--text-metadata)]">
                            {verB.verified
                              ? 'Reference record'
                              : 'Supplied text comparison'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="p-6 bg-[var(--surface-card-elevated)] border border-[var(--border-sand)]/30 rounded-3xl space-y-3">
                      <div className="caption-3 font-mono text-[var(--text-secondary)]">
                        STASIS REASONING SYNTHESIS & UNCERTAINTY POSTURE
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
