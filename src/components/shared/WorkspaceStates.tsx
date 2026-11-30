import React from 'react';
import { INITIAL_DOCUMENTS } from '../../data/indianLabourCorpus';
import { BrandLogo } from './BrandLogo';
import { WarningCircle, ArrowCounterClockwise, PlusCircle } from '@phosphor-icons/react';

export type ViewPreviewState = 'ready' | 'loading' | 'empty' | 'error';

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

interface WorkspaceStateToolbarProps {
  viewState: ViewPreviewState;
  onChangeState: (next: ViewPreviewState) => void;
  corpusLabel?: string;
}

export const WorkspaceStateToolbar: React.FC<WorkspaceStateToolbarProps> = ({
  viewState,
  onChangeState,
  corpusLabel = 'Illustrative demonstration dataset · Fictional sample instruments',
}) => {
  return (
    <div className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-2 caption-4 font-mono text-[var(--text-secondary)]">
        <span className="w-2 h-2 rounded-full bg-[var(--action-primary)] shrink-0" />
        <span>{corpusLabel}</span>
      </div>

      <div
        role="group"
        aria-label="Inspect view states"
        className="flex flex-wrap items-center gap-1"
      >
        <span className="caption-4 font-mono text-[var(--text-muted)] mr-1">
          View state:
        </span>
        {(
          [
            { id: 'ready', label: 'Live data' },
            { id: 'loading', label: 'Loading skeleton' },
            { id: 'empty', label: 'Empty state' },
            { id: 'error', label: 'Error state' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onChangeState(item.id)}
            className={`button-xsm py-1 px-2.5 rounded-md active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
              viewState === item.id
                ? 'bg-[var(--surface-forest)] text-[var(--text-primary)] border border-[var(--border-forest)]'
                : 'bg-[var(--surface-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
};

interface WorkspaceSkeletonProps {
  variant?: 'overview' | 'table-split' | 'comparison' | 'graph' | 'copilot';
}

/**
 * Interface-shaped skeleton loading state (B9: never a generic circular spinner).
 */
export const WorkspaceSkeleton: React.FC<WorkspaceSkeletonProps> = ({
  variant = 'overview',
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading workspace content"
      className="space-y-6"
    >
      <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-xl flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <BrandLogo size="sm" />
          <span className="caption-3 font-mono text-[var(--text-secondary)]">
            Synchronizing page anchored provisions and provenance index...
          </span>
        </div>
        <span className="caption-4 font-mono text-[var(--text-metadata)]">
          Verifying SHA 256 checksums
        </span>
      </div>

      {variant === 'overview' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="p-6 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-2xl space-y-3 animate-pulse"
              >
                <div className="h-3 w-28 bg-[var(--surface-card-elevated)] rounded-sm" />
                <div className="h-8 w-16 bg-[var(--border-card)] rounded-md" />
                <div className="h-3 w-40 bg-[var(--surface-card-elevated)] rounded-sm" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 p-6 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-2xl space-y-4 animate-pulse">
              <div className="h-4 w-48 bg-[var(--surface-card-elevated)] rounded-sm" />
              <div className="h-20 w-full bg-[var(--surface-card)] rounded-lg" />
              <div className="h-20 w-full bg-[var(--surface-card)] rounded-lg" />
            </div>
            <div className="lg:col-span-5 p-6 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-2xl space-y-4 animate-pulse">
              <div className="h-4 w-44 bg-[var(--surface-card-elevated)] rounded-sm" />
              <div className="h-32 w-full bg-[var(--surface-card)] rounded-lg" />
            </div>
          </div>
        </>
      )}

      {variant !== 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[0, 1].map((col) => (
            <div
              key={col}
              className="p-6 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-2xl space-y-4 animate-pulse"
            >
              <div className="flex items-center justify-between">
                <div className="h-3 w-36 bg-[var(--surface-card-elevated)] rounded-sm" />
                <div className="h-3 w-20 bg-[var(--surface-card-elevated)] rounded-sm" />
              </div>
              <div className="h-5 w-64 bg-[var(--border-card)] rounded-sm" />
              <div className="p-4 bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-lg space-y-2">
                <div className="h-3 w-full bg-[var(--surface-card-elevated)] rounded-sm" />
                <div className="h-3 w-11/12 bg-[var(--surface-card-elevated)] rounded-sm" />
                <div className="h-3 w-4/5 bg-[var(--surface-card-elevated)] rounded-sm" />
              </div>
              <div className="h-4 w-48 bg-[var(--surface-card-elevated)] rounded-sm" />
            </div>
          ))}
        </div>
      )}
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
        <BrandLogo size="md" />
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
          className="button-sm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 rounded-lg inline-flex items-center gap-2 active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
        >
          <PlusCircle size={16} weight="bold" />
          <span>{actionLabel}</span>
        </button>
      </div>
    </div>
  );
};

interface WorkspaceErrorStateProps {
  title: string;
  explanation: string;
  nextStep: string;
  actionLabel?: string;
  onRetry: () => void;
}

/**
 * Specific inline error state explaining what failed and what the user can do next (B8/B9).
 */
export const WorkspaceErrorState: React.FC<WorkspaceErrorStateProps> = ({
  title,
  explanation,
  nextStep,
  actionLabel = 'Restore verified corpus state',
  onRetry,
}) => {
  return (
    <div
      role="alert"
      className="p-6 bg-[var(--surface-card-inset)] border border-[var(--action-primary)] rounded-2xl space-y-4"
    >
      <div className="flex items-start gap-3">
        <WarningCircle size={22} className="text-[var(--action-primary)] shrink-0 mt-0.5" />
        <div className="space-y-2">
          <h3 className="title-2 text-[var(--text-primary)]">{title}</h3>
          <p className="body-6 text-[var(--text-secondary)]">{explanation}</p>
          <p className="caption-2 font-mono text-[var(--text-metadata)]">
            Next step: {nextStep}
          </p>
        </div>
      </div>
      <div className="pl-8">
        <button
          type="button"
          onClick={onRetry}
          className="button-sm py-2 px-3 text-[var(--text-primary)] bg-[var(--surface-forest)] hover:bg-[var(--surface-forest-elevated)] border border-[var(--border-forest)] rounded-lg inline-flex items-center gap-2 active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
        >
          <ArrowCounterClockwise size={16} />
          <span>{actionLabel}</span>
        </button>
      </div>
    </div>
  );
};
