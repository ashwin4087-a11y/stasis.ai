import React from 'react';
import { INITIAL_DOCUMENTS } from '../../data/indianLabourCorpus';
import { BrandLogo } from './BrandLogo';
import { PlusCircle } from '@phosphor-icons/react';

/**
 * Looks up the verified document version from the corpus without fabricating missing metadata.
 */
export function getDocumentVersionById(docId: string): {
  version: string;
  verified: boolean;
} {
  const found = INITIAL_DOCUMENTS.find((d) => d.id === docId);
  if (found && found.version) {
    return { version: found.version, verified: true };
  }
  return { version: 'Version not available in record', verified: false };
}

interface WorkspaceSkeletonProps {
  variant?: 'overview' | 'table-split' | 'comparison' | 'graph' | 'copilot';
}

/**
 * Interface-shaped skeleton loading state (B9: never a generic circular spinner).
 */
export const WorkspaceSkeleton: React.FC<WorkspaceSkeletonProps> = () => {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading content"
      className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-xl flex items-center gap-3 caption-2 text-[var(--text-secondary)]"
    >
      <BrandLogo size="sm" tone="light" />
      <span>Comparing provisions...</span>
    </div>
  );
};

interface WorkspaceEmptyStateProps {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
}

/**
 * Composed empty state with official BrandLogo, contextual explanation, and primary recovery action.
 */
export const WorkspaceEmptyState: React.FC<WorkspaceEmptyStateProps> = ({
  title,
  description,
  actionLabel,
  onAction,
}) => {
  return (
    <div className="p-8 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-2xl max-w-[680px] mx-auto text-center space-y-6">
      <div className="flex justify-center">
        <BrandLogo size="md" tone="light" />
      </div>
      <div className="space-y-2">
        <h3 className="title-1 text-[var(--text-primary)]">{title}</h3>
        <p className="body-6 text-[var(--text-secondary)] max-w-[520px] mx-auto">
          {description}
        </p>
      </div>
      <div className="flex justify-center">
        <button
          type="button"
          onClick={onAction}
          className="button-sm py-2 px-3 text-[var(--text-on-dark)] bg-[var(--action-primary)] hover:bg-[var(--surface-forest-elevated)] rounded-lg inline-flex items-center gap-2 active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-gold)]"
        >
          <PlusCircle size={16} weight="bold" />
          <span>{actionLabel}</span>
        </button>
      </div>
    </div>
  );
};
