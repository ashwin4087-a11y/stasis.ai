import React from 'react';
import {
  LegalDocument,
  LegalClaim,
  LegalFinding,
  ResearchCollection,
  StatutoryObligation,
  RegulatoryChangeEvent,
} from '../types/stasis';
import { WorkspaceSectionId } from './layout/EditorialLandingView';
import {
  CountUpTabular,
  SpotlightSurface,
} from './effects/ReactBitsEffects';
import { getDocumentVersionById } from './shared/WorkspaceStates';
import {
  FileText,
  Scales,
  FolderOpen,
  ChatCircleText,
  ArrowRight,
} from '@phosphor-icons/react';

interface WorkspaceOverviewViewProps {
  documents: LegalDocument[];
  collections: ResearchCollection[];
  claims: LegalClaim[];
  findings: LegalFinding[];
  obligations: StatutoryObligation[];
  regulatoryChanges: RegulatoryChangeEvent[];
  onNavigate: (section: WorkspaceSectionId) => void;
}

export const WorkspaceOverviewView: React.FC<WorkspaceOverviewViewProps> = ({
  documents,
  collections,
  claims,
  findings,
  obligations,
  regulatoryChanges,
  onNavigate,
}) => {
  const uploadedPdfCount = documents.filter(
    (doc) => doc.type === 'Uploaded PDF'
  ).length;
  const referenceDocCount = Math.max(0, documents.length - uploadedPdfCount);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div>
          <div className="caption-3 font-mono text-[var(--text-metadata)] mb-1">
            WORKSPACE OVERVIEW
          </div>
          <h1 className="heading-4 text-[var(--text-primary)]">
            Research intelligence workspace
          </h1>
          <p className="body-6 text-[var(--text-secondary)] mt-1">
            Upload documents, organize domain-scoped collections, compare provisions, and ask evidence-grounded questions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('documents')}
            className="button-sm py-2 px-3 text-[var(--text-secondary)] bg-[var(--surface-forest)] hover:bg-[var(--surface-forest-elevated)] border border-[var(--border-forest)] rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
          >
            Manage documents & collections
          </button>
          <button
            type="button"
            onClick={() => onNavigate('research')}
            className="button-sm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
          >
            Open research copilot
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SpotlightSurface
          as="button"
          type="button"
          onClick={() => onNavigate('documents')}
          className="text-left p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-forest)] rounded-2xl active:scale-[0.98] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
        >
          <div className="flex items-center justify-between caption-3 font-mono text-[var(--text-metadata)]">
            <span>DOCUMENTS</span>
            <FileText size={18} className="text-[var(--text-secondary)]" />
          </div>
          <div className="heading-4 text-[var(--text-primary)] mt-2">
            <CountUpTabular end={documents.length} />
          </div>
          <div className="caption-2 text-[var(--text-secondary)] mt-1">
            {uploadedPdfCount} indexed PDF{uploadedPdfCount === 1 ? '' : 's'} ·{' '}
            {referenceDocCount} reference
          </div>
        </SpotlightSurface>

        <SpotlightSurface
          as="button"
          type="button"
          onClick={() => onNavigate('documents')}
          className="text-left p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-forest)] rounded-2xl active:scale-[0.98] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
        >
          <div className="flex items-center justify-between caption-3 font-mono text-[var(--text-metadata)]">
            <span>COLLECTIONS</span>
            <FolderOpen size={18} className="text-[var(--text-secondary)]" />
          </div>
          <div className="heading-4 text-[var(--text-primary)] mt-2">
            <CountUpTabular end={collections.length} />
          </div>
          <div className="caption-2 text-[var(--text-secondary)] mt-1">
            Saved research scopes for Legal and Academic queries
          </div>
        </SpotlightSurface>

        <SpotlightSurface
          as="button"
          type="button"
          onClick={() => onNavigate('comparison')}
          className="text-left p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--action-primary)] rounded-2xl active:scale-[0.98] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
        >
          <div className="flex items-center justify-between caption-3 font-mono text-[var(--action-primary)]">
            <span>DOCUMENT COMPARISON</span>
            <Scales size={18} className="text-[var(--action-primary)]" />
          </div>
          <div className="heading-4 text-[var(--action-primary)] mt-2">
            <CountUpTabular end={findings.length} /> Pairs
          </div>
          <div className="caption-2 text-[var(--text-secondary)] mt-1">
            {claims.length} extracted claims linked to source passages
          </div>
        </SpotlightSurface>

        <SpotlightSurface
          as="button"
          type="button"
          onClick={() => onNavigate('research')}
          className="text-left p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-forest)] rounded-2xl active:scale-[0.98] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
        >
          <div className="flex items-center justify-between caption-3 font-mono text-[var(--text-metadata)]">
            <span>RESEARCH COPILOT</span>
            <ChatCircleText size={18} className="text-[var(--text-secondary)]" />
          </div>
          <div className="title-1 text-[var(--text-primary)] mt-2">
            Grounded Q&A
          </div>
          <div className="caption-2 text-[var(--text-secondary)] mt-1">
            Hybrid retrieval with verbatim passage verification
          </div>
        </SpotlightSurface>
      </div>

      {/* Active Comparison Queue & Quick Workflows */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4">
          <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
            <div>
              <div className="caption-3 font-mono text-[var(--text-metadata)]">
                PROVISION COMPARISON QUEUE
              </div>
              <h2 className="title-2 text-[var(--text-primary)] mt-1">
                Recent comparison pairs for review
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('comparison')}
              className="button-xsm py-2 px-3 text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface-card-elevated)] rounded-lg flex items-center gap-1.5 active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
            >
              <span>Open comparison</span>
              <ArrowRight size={14} weight="bold" />
            </button>
          </div>

          <div className="space-y-3">
            {findings.slice(0, 3).map((f) => {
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
                      {f.id} · {f.pairId} · Legal: {f.legalLayer}
                    </span>
                    <span className="text-[var(--text-secondary)]">{f.reviewStatus}</span>
                  </div>
                  <div className="title-4 text-[var(--text-primary)]">
                    {f.outputLabel}
                  </div>
                  <div className="caption-4 font-mono text-[var(--text-secondary)] space-y-1">
                    <div>
                      A: {f.documentA.title} · {verA.version} · {f.documentA.section} · Page {f.documentA.page}
                    </div>
                    <div>
                      B: {f.documentB.title} · {verB.version} · {f.documentB.section} · Page {f.documentB.page}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4">
            <div className="caption-3 font-mono text-[var(--text-metadata)]">
              CORE RESEARCH WORKFLOW
            </div>
            <h2 className="title-2 text-[var(--text-primary)]">
              From uploaded sources to verified answers
            </h2>
            <ol className="space-y-2.5 caption-2 text-[var(--text-secondary)] list-decimal list-inside">
              <li>Upload PDFs tagged as Legal or Academic in Document Intelligence.</li>
              <li>Group indexed documents into domain-specific collections.</li>
              <li>Open a collection in Research Copilot to run hybrid retrieval.</li>
              <li>Click any citation to inspect the highlighted source passage.</li>
            </ol>
            <div className="pt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('documents')}
                className="button-xsm py-2 px-3 bg-[var(--action-primary)] text-[var(--text-primary)] rounded-lg hover:opacity-90 cursor-pointer"
              >
                Go to Document Intelligence
              </button>
              <button
                type="button"
                onClick={() => onNavigate('temporal_compliance')}
                className="button-xsm py-2 px-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-lg cursor-pointer"
              >
                Temporal obligations ({obligations.length})
              </button>
            </div>
          </div>

          <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3">
            <div className="caption-3 font-mono text-[var(--text-metadata)]">
              REGULATORY UPDATES TRACKED ({regulatoryChanges.length})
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
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
