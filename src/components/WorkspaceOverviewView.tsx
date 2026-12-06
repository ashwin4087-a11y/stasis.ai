import React from 'react';
import {
  LegalDocument,
  LegalClaim,
  LegalFinding,
  ResearchCollection,
  StatutoryObligation,
} from '../types/stasis';
import { WorkspaceSectionId } from './layout/EditorialLandingView';
import { getDocumentVersionById } from './shared/WorkspaceStates';
import {
  FileText,
  Scales,
  FolderOpen,
  ChatCircleText,
  ShieldCheck,
  FlowArrow,
  ArrowRight,
} from '@phosphor-icons/react';

interface WorkspaceOverviewViewProps {
  documents: LegalDocument[];
  collections: ResearchCollection[];
  claims: LegalClaim[];
  findings: LegalFinding[];
  obligations: StatutoryObligation[];
  onNavigate: (section: WorkspaceSectionId) => void;
}

export const WorkspaceOverviewView: React.FC<WorkspaceOverviewViewProps> = ({
  documents,
  collections,
  claims,
  findings,
  obligations,
  onNavigate,
}) => {
  const uploadedPdfCount = documents.filter(
    (doc) => doc.type === 'Uploaded PDF'
  ).length;
  const referenceDocCount = Math.max(0, documents.length - uploadedPdfCount);
  const liveFindingCount = findings.filter((f) => f.id.startsWith('LIVE-')).length;
  const sampleFindingCount = Math.max(0, findings.length - liveFindingCount);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
        <div>
          <h1 className="heading-4 text-[var(--text-primary)]">Workspace</h1>
          <p className="body-6 text-[var(--text-secondary)] mt-0.5">
            Documents, domain-scoped collections, grounded Q&amp;A, and verification tools.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('documents')}
            className="button-xsm py-2 px-3 text-[var(--text-secondary)] bg-[var(--surface-forest)] hover:bg-[var(--surface-forest-elevated)] border border-[var(--border-forest)] rounded-lg cursor-pointer"
          >
            Documents &amp; Collections
          </button>
          <button
            type="button"
            onClick={() => onNavigate('research')}
            className="button-xsm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 rounded-lg cursor-pointer"
          >
            Open Copilot
          </button>
        </div>
      </div>

      {/* Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('documents')}
          className="text-left p-4 bg-[var(--surface-card)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-card)] rounded-xl transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between caption-4 font-mono text-[var(--text-metadata)]">
            <span>INDEXED PDFS</span>
            <FileText size={16} className="text-[var(--text-secondary)]" />
          </div>
          <div className="heading-3 text-[var(--text-primary)] mt-1.5 tabular-nums">
            {uploadedPdfCount}
          </div>
          <div className="caption-4 text-[var(--text-secondary)] mt-0.5">
            {referenceDocCount} illustrative sample{referenceDocCount === 1 ? '' : 's'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('documents')}
          className="text-left p-4 bg-[var(--surface-card)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-card)] rounded-xl transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between caption-4 font-mono text-[var(--text-metadata)]">
            <span>COLLECTIONS</span>
            <FolderOpen size={16} className="text-[var(--text-secondary)]" />
          </div>
          <div className="heading-3 text-[var(--text-primary)] mt-1.5 tabular-nums">
            {collections.length}
          </div>
          <div className="caption-4 text-[var(--text-secondary)] mt-0.5">
            Legal &amp; Academic scopes
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('comparison')}
          className="text-left p-4 bg-[var(--surface-card)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-card)] rounded-xl transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between caption-4 font-mono text-[var(--action-primary)]">
            <span>COMPARISON</span>
            <Scales size={16} className="text-[var(--action-primary)]" />
          </div>
          <div className="heading-3 text-[var(--text-primary)] mt-1.5 tabular-nums">
            {liveFindingCount} live
          </div>
          <div className="caption-4 text-[var(--text-secondary)] mt-0.5">
            {sampleFindingCount} sample pairs · {claims.length} claims
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('research')}
          className="text-left p-4 bg-[var(--surface-card)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-card)] rounded-xl transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between caption-4 font-mono text-[var(--text-metadata)]">
            <span>COPILOT</span>
            <ChatCircleText size={16} className="text-[var(--text-secondary)]" />
          </div>
          <div className="title-1 text-[var(--text-primary)] mt-1.5">
            Grounded Q&amp;A
          </div>
          <div className="caption-4 text-[var(--text-secondary)] mt-0.5">
            Verified page citations
          </div>
        </button>
      </div>

      {/* Findings Queue & Workflow Shortcuts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 p-5 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl space-y-3">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
            <h2 className="title-3 text-[var(--text-primary)]">
              Comparison findings
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('comparison')}
              className="button-xsm py-1.5 px-2.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface-card-elevated)] rounded-lg inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Compare provisions</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div className="space-y-2.5">
            {findings.slice(0, 3).map((f) => {
              const verA = getDocumentVersionById(f.documentA.docId);
              const verB = getDocumentVersionById(f.documentB.docId);
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onNavigate('comparison')}
                  className="w-full text-left p-3.5 bg-[var(--surface-card-inset)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-subtle)] rounded-lg transition-colors cursor-pointer space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 caption-4 font-mono">
                    <span className="text-[var(--text-metadata)]">
                      {f.id} · {f.id.startsWith('LIVE-') ? 'Live comparison' : 'Illustrative sample'} · {f.legalLayer}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      {f.reviewStatus}
                    </span>
                  </div>
                  <div className="title-4 text-[var(--text-primary)]">
                    {f.outputLabel}
                  </div>
                  <div className="caption-4 font-mono text-[var(--text-secondary)] truncate">
                    {f.documentA.title} ({verA.version}, p.{f.documentA.page}) vs{' '}
                    {f.documentB.title} ({verB.version}, p.{f.documentB.page})
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-4 p-5 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl space-y-3 h-fit">
          <h2 className="title-3 text-[var(--text-primary)] pb-3 border-b border-[var(--border-subtle)]">
            Tools
          </h2>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => onNavigate('temporal_compliance')}
              className="w-full text-left p-3 bg-[var(--surface-card-inset)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-subtle)] rounded-lg flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <ShieldCheck size={16} className="text-[var(--action-primary)]" />
                <div>
                  <div className="title-4 text-[var(--text-primary)]">Policy Audit</div>
                  <div className="caption-4 text-[var(--text-secondary)]">
                    Check {obligations.length} obligations
                  </div>
                </div>
              </div>
              <ArrowRight size={14} className="text-[var(--text-muted)]" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('agents')}
              className="w-full text-left p-3 bg-[var(--surface-card-inset)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-subtle)] rounded-lg flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <FlowArrow size={16} className="text-[var(--text-secondary)]" />
                <div>
                  <div className="title-4 text-[var(--text-primary)]">Agent Workflow</div>
                  <div className="caption-4 text-[var(--text-secondary)]">
                    Structured analysis draft
                  </div>
                </div>
              </div>
              <ArrowRight size={14} className="text-[var(--text-muted)]" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('system')}
              className="w-full text-left p-3 bg-[var(--surface-card-inset)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-subtle)] rounded-lg flex items-center justify-between gap-2 cursor-pointer"
            >
              <div>
                <div className="title-4 text-[var(--text-primary)]">System Status</div>
                <div className="caption-4 text-[var(--text-secondary)]">
                  Backend &amp; database health check
                </div>
              </div>
              <ArrowRight size={14} className="text-[var(--text-muted)]" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
