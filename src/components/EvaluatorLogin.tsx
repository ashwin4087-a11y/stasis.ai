import React, { useState } from 'react';
import { LockKey, WarningCircle } from '@phosphor-icons/react';
import { BrandLogo } from './shared/BrandLogo';

interface EvaluatorLoginProps {
  onLogin: (password: string) => Promise<void>;
}

export const EvaluatorLogin: React.FC<EvaluatorLoginProps> = ({ onLogin }) => {
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password) {
      setErrorMessage('Enter the evaluator password to continue.');
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      await onLogin(password);
      setPassword('');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Authentication failed.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--surface-page)] text-[var(--text-primary)] flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-[var(--surface-card)] border border-[var(--border-card)] rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm">
        <div className="p-4 rounded-xl bg-[var(--surface-nav)] text-[var(--text-on-dark)] border border-[var(--border-forest)] flex items-center justify-between gap-3">
          <BrandLogo size="md" ariaLabel="STASIS.ai" />
          <span className="caption-4 font-mono px-2 py-0.5 rounded bg-[var(--surface-forest)] border border-[var(--accent-gold)]/50 text-[var(--accent-gold)]">
            EVALUATOR
          </span>
        </div>

        <div className="space-y-1.5">
          <h1 className="heading-4 text-[var(--text-primary)]">
            Read-only Evaluator Access
          </h1>
          <p className="body-6 text-[var(--text-secondary)]">
            Sign in with the shared evaluator password to browse the demo corpus, inspect citations, compare versions, and run grounded Copilot queries.
          </p>
          <p className="caption-3 px-3 py-2 rounded-lg bg-[var(--surface-card-inset)] border border-[var(--border-sand)] text-[var(--text-primary)]">
            Demo corpus — for evaluation only, not legal advice.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="block caption-3 font-mono text-[var(--text-metadata)]">
              EVALUATOR PASSWORD
            </span>
            <div className="relative">
              <LockKey
                size={16}
                className="text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
              />
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={isSubmitting}
                placeholder="Enter evaluator password"
                aria-label="Evaluator password"
                className="w-full pl-9 pr-3 py-2.5 body-6 bg-[var(--surface-card-inset)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-gold)]"
              />
            </div>
          </label>

          {errorMessage && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[var(--surface-card-inset)] border border-[var(--border-sand)] flex items-start gap-2 caption-2 text-[var(--text-alert)]"
            >
              <WarningCircle size={16} className="shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full button-sm py-2.5 px-4 text-[var(--text-on-dark)] bg-[var(--action-primary)] hover:bg-[var(--surface-forest-elevated)] rounded-lg disabled:opacity-50 cursor-pointer transition-colors"
          >
            {isSubmitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
};
