import React, { useState } from 'react';
import {
  LegalDocument,
  LegalClaim,
  LegalFinding,
  StatutoryObligation,
  RegulatoryChangeEvent,
} from '../types/stasis';
import { WorkspaceSectionId } from './layout/EditorialLandingView';
import {
  CountUpTabular,
  SpotlightSurface,
  DecryptedText,
} from './effects/ReactBitsEffects';
import {
  ViewPreviewState,
  WorkspaceStateToolbar,
  WorkspaceSkeleton,
  WorkspaceEmptyState,
  WorkspaceErrorState,
  getDocumentVersionById,
} from './shared/WorkspaceStates';
import {
  FileText,
  Scales,
  Warning,
  ClockCounterClockwise,
  ArrowRight,
} from '@phosphor-icons/react';

interface WorkspaceOverviewViewProps {
  documents: LegalDocument[];
  claims: LegalClaim[];
  findings: LegalFinding[];
  obligations: StatutoryObligation[];
  regulatoryChanges: RegulatoryChangeEvent[];
  onNavigate: (section: WorkspaceSectionId) => void;
}

export const WorkspaceOverviewView: React.FC<WorkspaceOverviewViewProps> = ({
  documents,
  claims,
  findings,
  obligations,
  regulatoryChanges,
  onNavigate,
}) => {
  const [viewState, setViewState] = useState<ViewPreviewState>('ready');

  const contradictionsCount = findings.filter(
    (f) => f.outputLabel === 'Potential contradiction detected'
  ).length;
  const contextRequiredCount = findings.filter(
    (f) => f.outputLabel === 'Possible contradiction; legal context required'
  ).length;
  const resolvedAmendmentCount = findings.filter(
    (f) => f.outputLabel === 'No contradiction established'
  ).length;
  const abstentionCount = findings.filter(
    (f) => f.outputLabel === 'Insufficient evidence'
  ).length;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div>
          <div className="caption-3 font-mono text-[var(--text-metadata)] mb-1">
            WORKSPACE OVERVIEW · INDIAN LABOUR & EMPLOYMENT LAW CORPUS
          </div>
          <h1 className="heading-4 text-[var(--text-primary)]">
            Executive corpus and consistency intelligence summary.
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('comparison')}
            className="button-sm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
          >
            Open two document comparison
          </button>
          <button
            type="button"
            onClick={() => onNavigate('research')}
            className="button-sm py-2 px-3 text-[var(--text-secondary)] bg-[var(--surface-forest)] hover:bg-[var(--surface-forest-elevated)] border border-[var(--border-forest)] rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
          >
            Ask research copilot
          </button>
        </div>
      </div>

      {/* State & Illustrative Corpus Provenance Toolbar */}
      <WorkspaceStateToolbar
        viewState={viewState}
        onChangeState={setViewState}
      />

      {viewState === 'loading' && <WorkspaceSkeleton variant="overview" />}

      {viewState === 'empty' && (
        <WorkspaceEmptyState
          title="No statutory instruments loaded in this workspace"
          description="Upload a Central Act, its implementing Rules and any commencement notifications to extract structured claims and examine potential inconsistencies."
          actionLabel="Load illustrative Indian labour corpus"
          onAction={() => setViewState('ready')}
        />
      )}

      {viewState === 'error' && (
        <WorkspaceErrorState
          title="Unable to synchronize workspace summary metrics"
          explanation="The local PostgreSQL provenance index did not return the latest finding counts within the expected window."
          nextStep="Reload the verified illustrative dataset or inspect individual instruments in Document intelligence."
          onRetry={() => setViewState('ready')}
        />
      )}

      {viewState === 'ready' && (
        <>
          {/* 4 Primary Institutional Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <SpotlightSurface
              as="button"
              type="button"
              onClick={() => onNavigate('documents')}
              className="text-left p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-forest)] rounded-2xl active:scale-[0.98] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
            >
              <div className="flex items-center justify-between caption-3 font-mono text-[var(--text-metadata)]">
                <span>INGESTED INSTRUMENTS</span>
                <FileText size={18} className="text-[var(--text-secondary)]" />
              </div>
              <div className="heading-4 text-[var(--text-primary)] mt-2">
                <CountUpTabular end={documents.length} />
              </div>
              <div className="caption-2 text-[var(--text-secondary)] mt-1">
                Central Acts, Rules, Notifications & Tamil Nadu Gazette
              </div>
            </SpotlightSurface>

            <SpotlightSurface
              as="button"
              type="button"
              onClick={() => onNavigate('documents')}
              className="text-left p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-forest)] rounded-2xl active:scale-[0.98] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
            >
              <div className="flex items-center justify-between caption-3 font-mono text-[var(--text-metadata)]">
                <span>STRUCTURED CLAIMS</span>
                <Scales size={18} className="text-[var(--text-secondary)]" />
              </div>
              <div className="heading-4 text-[var(--text-primary)] mt-2">
                <CountUpTabular end={claims.length} />
              </div>
              <div className="caption-2 text-[var(--text-secondary)] mt-1">
                Page anchored Pydantic obligations with verbatim source checks
              </div>
            </SpotlightSurface>

            <SpotlightSurface
              as="button"
              type="button"
              onClick={() => onNavigate('findings')}
              className="text-left p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--action-primary)] rounded-2xl active:scale-[0.98] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
            >
              <div className="flex items-center justify-between caption-3 font-mono text-[var(--action-primary)]">
                <span>FLAGGED INCONSISTENCIES</span>
                <Warning size={18} className="text-[var(--action-primary)]" />
              </div>
              <div className="heading-4 text-[var(--action-primary)] mt-2">
                <CountUpTabular
                  end={contradictionsCount + contextRequiredCount}
                />
              </div>
              <div className="caption-2 text-[var(--text-secondary)] mt-1">
                {contradictionsCount} direct conflict · {contextRequiredCount}{' '}
                context required
              </div>
            </SpotlightSurface>

            <SpotlightSurface
              as="button"
              type="button"
              onClick={() => onNavigate('temporal_compliance')}
              className="text-left p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-forest)] rounded-2xl active:scale-[0.98] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
            >
              <div className="flex items-center justify-between caption-3 font-mono text-[var(--text-metadata)]">
                <span>TEMPORAL & POLICY AUDITS</span>
                <ClockCounterClockwise size={18} className="text-[var(--text-secondary)]" />
              </div>
              <div className="heading-4 text-[var(--text-primary)] mt-2">
                <CountUpTabular end={obligations.length} /> Obligations
              </div>
              <div className="caption-2 text-[var(--text-secondary)] mt-1">
                {regulatoryChanges.length} notified regulatory shifts tracked
              </div>
            </SpotlightSurface>
          </div>

          {/* Main Two-Column Executive Overview (Outer rounded-3xl = 24px, p-6 = 24px -> inner cards rounded-lg = 8px) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Three-Layer Classification Distribution & Recent Findings */}
            <div className="lg:col-span-7 p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
                <div>
                  <div className="caption-3 font-mono text-[var(--text-metadata)]">
                    THREE LAYER CLASSIFICATION TAXONOMY
                  </div>
                  <h2 className="title-2 text-[var(--text-primary)] mt-1">
                    Active relationship findings and human review queue
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('findings')}
                  className="button-xsm py-2 px-3 text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface-card-elevated)] rounded-lg flex items-center gap-1.5 active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                >
                  <span>Inspect all findings</span>
                  <ArrowRight size={14} weight="bold" />
                </button>
              </div>

              {/* 4-Category Blueprint Verdict Breakdown Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg">
                  <div className="caption-4 font-mono text-[var(--action-primary)]">
                    POTENTIAL CONFLICT
                  </div>
                  <div className="title-1 text-[var(--text-primary)] mt-1">
                    {contradictionsCount}
                  </div>
                  <div className="caption-5 text-[var(--text-secondary)]">
                    Potential contradiction detected
                  </div>
                </div>

                <div className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg">
                  <div className="caption-4 font-mono text-[var(--text-secondary)]">
                    CONTEXT REQUIRED
                  </div>
                  <div className="title-1 text-[var(--text-primary)] mt-1">
                    {contextRequiredCount}
                  </div>
                  <div className="caption-5 text-[var(--text-secondary)]">
                    Possible contradiction; legal context required
                  </div>
                </div>

                <div className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg">
                  <div className="caption-4 font-mono text-[var(--text-metadata)]">
                    RESOLVED AMENDMENT
                  </div>
                  <div className="title-1 text-[var(--text-metadata)] mt-1">
                    {resolvedAmendmentCount}
                  </div>
                  <div className="caption-5 text-[var(--text-secondary)]">
                    No contradiction established
                  </div>
                </div>

                <div className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg">
                  <div className="caption-4 font-mono text-[var(--text-muted)]">
                    ABSTENTION
                  </div>
                  <div className="title-1 text-[var(--text-muted)] mt-1">
                    {abstentionCount}
                  </div>
                  <div className="caption-5 text-[var(--text-secondary)]">
                    Insufficient evidence
                  </div>
                </div>
              </div>

              {/* Highlighted Findings Rows with Full 5-Part Provenance */}
              <div className="space-y-3">
                {findings.map((f) => {
                  const verA = getDocumentVersionById(f.documentA.docId);
                  const verB = getDocumentVersionById(f.documentB.docId);
                  return (
                    <div
                      key={f.id}
                      onClick={() => onNavigate('comparison')}
                      className="p-4 bg-[var(--surface-card-inset)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-forest)] rounded-lg transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 caption-2 font-mono">
                        <span className="text-[var(--text-metadata)]">
                          <DecryptedText text={`${f.id} · ${f.pairId}`} /> ·
                          Semantic: {f.semanticLayer} · Legal: {f.legalLayer}
                        </span>
                        <span className="text-[var(--text-secondary)]">{f.reviewStatus}</span>
                      </div>
                      <div className="title-4 text-[var(--text-primary)]">
                        {f.outputLabel}
                      </div>
                      <div className="caption-4 font-mono text-[var(--text-secondary)] space-y-1">
                        <div>
                          A: {f.documentA.title} · {verA.version} ·{' '}
                          {f.documentA.section} · Page {f.documentA.page}
                        </div>
                        <div>
                          B: {f.documentB.title} · {verB.version} ·{' '}
                          {f.documentB.section} · Page {f.documentB.page}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right: Temporal Commencement & Instrument Hierarchy Overview */}
            <div className="lg:col-span-5 space-y-6">
              <div className="p-6 bg-[var(--surface-forest)] text-[var(--text-primary)] border border-[var(--border-forest)] rounded-3xl space-y-4">
                <div className="caption-3 font-mono text-[var(--text-secondary)]">
                  CORE DIFFERENTIATOR · TEMPORAL LEGAL REASONING
                </div>
                <h2 className="title-1 text-[var(--text-primary)]">
                  Why publication date alone cannot establish legal precedence.
                </h2>
                <p className="body-6 text-[var(--text-secondary)]">
                  In our illustrative Indian Labour Law corpus, Amendment G.S.R.
                  412(E) extending Form IV annual returns from 30 days to 45
                  days was published on <strong>10 June 2025</strong>, but did
                  not enter into force until Commencement Notification S.O.
                  2891(E) appointed <strong>1 August 2025</strong>.
                </p>
                <div className="p-4 bg-[var(--surface-nav)] border border-[var(--border-forest)] rounded-lg font-mono caption-2 space-y-1 text-[var(--text-secondary)]">
                  <div>• Query on 2025 07 01 → 30 Day Rule (v1.0) governs</div>
                  <div>• Query on 2025 08 15 → 45 Day Rule (v2.0) governs</div>
                  <div className="text-[var(--action-primary)]">
                    • Circular Ret 09 (2025 09 05) → Flagged 15 Day conflict
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('temporal_compliance')}
                  className="w-full button-sm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                >
                  Open temporal point in time reconstructor
                </button>
              </div>

              <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3">
                <div className="caption-3 font-mono text-[var(--text-metadata)]">
                  RECENT REGULATORY CHANGE ALERTS
                </div>
                {regulatoryChanges.slice(0, 2).map((chg) => (
                  <div
                    key={chg.id}
                    onClick={() => onNavigate('temporal_compliance')}
                    className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] hover:border-[var(--border-forest)] rounded-lg cursor-pointer space-y-1 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  >
                    <div className="flex items-center justify-between caption-2 font-mono">
                      <span className="text-[var(--action-primary)]">
                        {chg.changeCategory}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        Effective: {chg.effectiveDate} · Page {chg.pageCitation}
                      </span>
                    </div>
                    <div className="title-5 text-[var(--text-primary)]">
                      {chg.instrumentTitle}
                    </div>
                    <div className="caption-5 text-[var(--text-secondary)] line-clamp-2">
                      {chg.impactSummary}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
