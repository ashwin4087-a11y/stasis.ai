import React from 'react';
import { BrandLogo } from '../shared/BrandLogo';
import {
  ArrowRight,
  ChatCircleText,
  FileText,
  FolderOpen,
  Scales,
  ShieldCheck,
} from '@phosphor-icons/react';

export type WorkspaceSectionId =
  | 'overview'
  | 'documents'
  | 'comparison'
  | 'findings'
  | 'research'
  | 'agents'
  | 'temporal_compliance'
  | 'system';

interface EditorialLandingViewProps {
  onEnterWorkspace: (section?: WorkspaceSectionId) => void;
  documentCount: number;
}

export const EditorialLandingView: React.FC<EditorialLandingViewProps> = ({
  onEnterWorkspace,
  documentCount,
}) => {
  const modules: {
    id: WorkspaceSectionId;
    title: string;
    description: string;
    icon: React.FC<{ size?: number; className?: string }>;
  }[] = [
    {
      id: 'documents',
      title: 'Documents & Collections',
      description:
        'Upload PDFs, filter Legal and Academic domains, manage collections, and inspect extracted chunks.',
      icon: FileText,
    },
    {
      id: 'research',
      title: 'Grounded Copilot',
      description:
        'Ask questions across scoped collections and inspect verbatim citations against source pages.',
      icon: ChatCircleText,
    },
    {
      id: 'comparison',
      title: 'Provision Comparison',
      description:
        'Compare two provisions by semantic relationship, legal authority, and effective date.',
      icon: Scales,
    },
    {
      id: 'temporal_compliance',
      title: 'Policy Audit',
      description:
        'Evaluate internal compliance clauses against statutory obligations for deadline or threshold gaps.',
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--surface-page)] text-[var(--text-primary)] flex flex-col">
      {/* Compact SaaS Top Header */}
      <header className="border-b border-[var(--border-forest)] bg-[var(--surface-nav)]">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <BrandLogo size="md" ariaLabel="STASIS.ai" />

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline caption-4 font-mono text-[var(--text-metadata)]">
              {documentCount} indexed PDF{documentCount === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={() => onEnterWorkspace('overview')}
              className="button-xsm py-2 px-3.5 bg-[var(--action-primary)] text-[var(--text-primary)] hover:opacity-90 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Open workspace</span>
              <ArrowRight size={14} weight="bold" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Product Entry */}
      <main id="main-content" className="flex-1 flex items-center">
        <div className="max-w-[1120px] w-full mx-auto px-4 sm:px-6 py-12 space-y-10">
          <div className="max-w-[680px] space-y-4">
            <div className="caption-4 font-mono text-[var(--text-metadata)]">
              RESEARCH INTELLIGENCE WORKSPACE
            </div>
            <h1 className="heading-1 text-[var(--text-primary)]">
              Evidence-grounded legal and academic research.
            </h1>
            <p className="body-3 text-[var(--text-secondary)]">
              Upload documents, organise domain-scoped collections, compare provisions, and verify every answer against page-level source text.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onEnterWorkspace('documents')}
                className="button-sm py-2 px-4 bg-[var(--action-primary)] text-[var(--text-primary)] hover:opacity-90 rounded-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <FolderOpen size={16} />
                <span>Documents & collections</span>
              </button>
              <button
                type="button"
                onClick={() => onEnterWorkspace('research')}
                className="button-sm py-2 px-4 bg-[var(--surface-card)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-card)] text-[var(--text-primary)] rounded-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <ChatCircleText size={16} />
                <span>Open Copilot</span>
              </button>
            </div>
          </div>

          {/* Core Capability Shortcuts */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {modules.map((mod) => {
              const Icon = mod.icon;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => onEnterWorkspace(mod.id)}
                  className="text-left p-5 bg-[var(--surface-card)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-card)] hover:border-[var(--border-sand)]/40 rounded-xl space-y-2.5 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between text-[var(--text-secondary)]">
                    <Icon size={18} />
                    <ArrowRight size={14} className="text-[var(--text-muted)]" />
                  </div>
                  <div className="title-4 text-[var(--text-primary)]">
                    {mod.title}
                  </div>
                  <p className="caption-2 text-[var(--text-secondary)]">
                    {mod.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-[var(--border-subtle)] bg-[var(--surface-footer)]">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 caption-4 text-[var(--text-muted)]">
          <div className="flex items-center gap-2.5">
            <BrandLogo size="sm" ariaLabel="STASIS.ai" />
            <span>STASIS.ai — Grounded in verifiable evidence.</span>
          </div>
          <span>
            Findings cite extracted passages and require independent professional review.
          </span>
        </div>
      </footer>
    </div>
  );
};
