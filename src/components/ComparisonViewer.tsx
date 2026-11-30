import React, { useState, useRef } from 'react';
import { LegalFinding } from '../types/stasis';
import {
  CheckCircle,
  Warning,
  Question,
  ShieldWarning,
  FileText,
  Scales,
  ArrowRight,
} from '@phosphor-icons/react';
import { gsap, useGSAP } from '../animations/gsap/gsapConfig';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { DecryptedText, SpotlightSurface } from './effects/ReactBitsEffects';
import {
  ViewPreviewState,
  WorkspaceStateToolbar,
  WorkspaceSkeleton,
  WorkspaceEmptyState,
  WorkspaceErrorState,
  getDocumentVersionById,
} from './shared/WorkspaceStates';

interface ComparisonViewerProps {
  findings: LegalFinding[];
  onUpdateFindingStatus: (
    id: string,
    status: LegalFinding['reviewStatus'],
    notes?: string
  ) => void;
  mode?: 'comparison' | 'findings';
  onOpenInComparison?: (findingId: string) => void;
}

export const ComparisonViewer: React.FC<ComparisonViewerProps> = ({
  findings,
  onUpdateFindingStatus,
  mode = 'comparison',
  onOpenInComparison,
}) => {
  const [viewState, setViewState] = useState<ViewPreviewState>('ready');
  const [selectedFilter, setSelectedFilter] = useState<string>('ALL');
  const [selectedFindingId, setSelectedFindingId] = useState<string>(
    findings[0]?.id || 'FND-001'
  );
  const [noteInput] = useState<string>('');
  const prefersReducedMotion = useReducedMotion();
  const detailContainerRef = useRef<HTMLDivElement | null>(null);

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
      dependencies: [
        selectedFindingId,
        mode,
        prefersReducedMotion,
        viewState,
      ],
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
        return <ShieldWarning size={16} className="text-[var(--action-primary)] shrink-0" />;
      case 'Possible contradiction; legal context required':
        return <Warning size={16} className="text-[var(--text-secondary)] shrink-0" />;
      case 'No contradiction established':
        return <CheckCircle size={16} className="text-[var(--text-metadata)] shrink-0" />;
      case 'Insufficient evidence':
        return <Question size={16} className="text-[var(--text-muted)] shrink-0" />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div>
          <div className="caption-3 font-mono text-[var(--text-metadata)] mb-1">
            {mode === 'findings'
              ? 'FINDINGS EXPLORER · STRUCTURED RESEARCH RESULTS & HUMAN VERIFICATION QUEUE'
              : 'SIGNATURE MODULE · TWO DOCUMENT COMPARISON & THREE LAYER REASONING ENGINE'}
          </div>
          <h1 className="heading-4 text-[var(--text-primary)]">
            {mode === 'findings'
              ? 'Evidence backed relationship findings explorer.'
              : 'Side by side document comparison and contradiction viewer.'}
          </h1>
        </div>

        {/* Interactive Filter Segmented Control using the exact 4 Blueprint Verdict Labels */}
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

      {/* State & Illustrative Corpus Provenance Toolbar */}
      <WorkspaceStateToolbar
        viewState={viewState}
        onChangeState={setViewState}
      />

      {viewState === 'loading' && <WorkspaceSkeleton variant="comparison" />}

      {viewState === 'empty' && (
        <WorkspaceEmptyState
          title="No provision pairs selected for comparison"
          description="Select two statutory instruments or reset the verdict filter to inspect semantic, legal and temporal relationships with verbatim page citations."
          actionLabel="Show all relationship findings"
          onAction={() => {
            setSelectedFilter('ALL');
            setViewState('ready');
          }}
        />
      )}

      {viewState === 'error' && (
        <WorkspaceErrorState
          title="Three layer relationship comparison could not be completed"
          explanation="The verification gate rejected the candidate comparison because one passage lacked a verifiable page anchor in the source PDF."
          nextStep="Reload the verified instrument pairs or inspect the source provisions in Document intelligence."
          onRetry={() => setViewState('ready')}
        />
      )}

      {viewState === 'ready' && (
        <>
          {filteredFindings.length === 0 ? (
            <WorkspaceEmptyState
              title="No findings match the selected verdict label"
              description="Reset the verdict filter to view all five relationship findings across the illustrative Indian labour law corpus."
              actionLabel="Reset verdict filter"
              onAction={() => setSelectedFilter('ALL')}
            />
          ) : mode === 'findings' ? (
            <div ref={detailContainerRef} className="space-y-4">
              {filteredFindings.map((item) => {
                const verA = getDocumentVersionById(item.documentA.docId);
                const verB = getDocumentVersionById(item.documentB.docId);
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
                          <span>Semantic: {item.semanticLayer}</span>
                          <span>·</span>
                          <span>Legal link: {item.legalLayer}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          {getStatusIcon(item.outputLabel)}
                          <h2
                            className={`title-1 ${getStatusColor(
                              item.outputLabel
                            )}`}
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
                        <DecryptedText text={`${item.id} · ${item.pairId}`} />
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
                  return (
                    <div ref={detailContainerRef} className="space-y-6">
                      {/* 3-Layer Legal Reasoning Model Breakdown */}
                      <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-6">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 caption-3 font-mono text-[var(--text-metadata)]">
                              <DecryptedText text={activeFinding.id} />
                              <span aria-hidden="true">·</span>
                              <span>Benchmark {activeFinding.pairId}</span>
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

                          {/* Human Review Action Controls */}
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
                                    noteInput || activeFinding.reviewerNotes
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

                        {/* Three Layer Matrix */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-2">
                            <div className="caption-3 font-mono text-[var(--text-metadata)]">
                              Layer 1 · Semantic relationship (NLI + rules)
                            </div>
                            <div className="title-4 text-[var(--text-primary)] capitalize">
                              {activeFinding.semanticLayer}
                            </div>
                            <p className="caption-2 text-[var(--text-secondary)]">
                              Evaluates whether raw textual deadlines,
                              thresholds and modalities state compatible
                              requirements.
                            </p>
                          </div>

                          <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-2">
                            <div className="caption-3 font-mono text-[var(--text-metadata)]">
                              Layer 2 · Legal relationship graph
                            </div>
                            <div className="title-4 text-[var(--text-secondary)] capitalize">
                              {activeFinding.legalLayer === 'none'
                                ? 'No reconciling link found'
                                : activeFinding.legalLayer}
                            </div>
                            <p className="caption-2 text-[var(--text-secondary)]">
                              Checks whether one provision amends, supersedes,
                              repeals or carves out an exception to the other.
                            </p>
                          </div>

                          <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-2">
                            <div className="caption-3 font-mono text-[var(--text-metadata)]">
                              Layer 3 · Temporal & jurisdictional applicability
                            </div>
                            <div className="caption-3 font-mono text-[var(--text-primary)]">
                              Same subject:{' '}
                              {activeFinding.applicabilityLayer.sameSubject
                                ? 'Yes'
                                : 'No'}{' '}
                              · Same jurisdiction:{' '}
                              {activeFinding.applicabilityLayer.sameJurisdiction
                                ? 'Yes'
                                : 'No'}{' '}
                              · Concurrent:{' '}
                              {activeFinding.applicabilityLayer
                                .overlappingEffectivePeriod
                                ? 'Yes'
                                : 'No'}
                            </div>
                            <p className="caption-2 text-[var(--text-secondary)]">
                              {activeFinding.applicabilityLayer.temporalDetails}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Side-by-Side Document Passages with Full 5-Part Provenance */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
                        {/* Document A Pane */}
                        <div className="flex flex-col justify-between p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4">
                          <div className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                              <div className="flex items-center gap-2">
                                <FileText
                                  size={16}
                                  className="text-[var(--text-metadata)] shrink-0"
                                />
                                <span className="caption-3 font-mono text-[var(--text-metadata)]">
                                  INSTRUMENT A · {activeFinding.documentA.docId}{' '}
                                  · {verA.version}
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
                                ? 'Verbatim citation & version verified ✓'
                                : 'Version not specified in record'}
                            </span>
                          </div>
                        </div>

                        {/* Document B Pane */}
                        <div className="flex flex-col justify-between p-6 bg-[var(--surface-card)] border border-[var(--action-primary)]/60 rounded-3xl space-y-4">
                          <div className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                              <div className="flex items-center gap-2">
                                <Scales
                                  size={16}
                                  className="text-[var(--action-primary)] shrink-0"
                                />
                                <span className="caption-3 font-mono text-[var(--action-primary)]">
                                  INSTRUMENT B · {activeFinding.documentB.docId}{' '}
                                  · {verB.version}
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
                                ? 'Verbatim citation & version verified ✓'
                                : 'Version not specified in record'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Reasoning & Explainability Footer */}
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
          )}
        </>
      )}
    </div>
  );
};
