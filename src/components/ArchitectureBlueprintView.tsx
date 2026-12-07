import React, { useState } from 'react';
import { stasisApi } from '../lib/api';

export const ArchitectureBlueprintView: React.FC = () => {
  const [isProbing, setIsProbing] = useState<boolean>(false);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [healthProbeResult, setHealthProbeResult] = useState<{
    checkedAt: string;
    endpoint: string;
    payload: Record<string, unknown>;
  } | null>(null);

  const handleRunHealthProbe = async (
    endpoint: 'GET /health' | 'GET /api/v1/health'
  ) => {
    setIsProbing(true);
    setProbeError(null);
    try {
      const target = endpoint === 'GET /health' ? 'root' : 'v1';
      const payload = await stasisApi.probeHealth(target);
      setHealthProbeResult({
        checkedAt: new Date().toISOString(),
        endpoint,
        payload,
      });
    } catch (error) {
      setProbeError(
        error instanceof Error
          ? error.message
          : 'Backend health check failed.'
      );
      setHealthProbeResult(null);
    } finally {
      setIsProbing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
        <div>
          <h1 className="heading-4 text-[var(--text-primary)]">System Status</h1>
          <p className="body-6 text-[var(--text-secondary)] mt-0.5">
            Verify connectivity to the STASIS API and PostgreSQL vector store.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isProbing}
            onClick={() => void handleRunHealthProbe('GET /api/v1/health')}
            className="button-xsm py-2 px-3 bg-[var(--action-primary)] hover:bg-[var(--surface-forest-elevated)] disabled:opacity-50 text-[var(--text-on-dark)] rounded-lg cursor-pointer"
          >
            {isProbing ? 'Checking...' : 'Check API & database'}
          </button>
          <button
            type="button"
            disabled={isProbing}
            onClick={() => void handleRunHealthProbe('GET /health')}
            className="button-xsm py-2 px-3 bg-[var(--surface-card)] hover:bg-[var(--surface-card-elevated)] disabled:opacity-50 border border-[var(--border-card)] text-[var(--text-secondary)] rounded-lg cursor-pointer"
          >
            Check service health
          </button>
        </div>
      </div>

      <div className="p-5 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl space-y-4">
        {probeError && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-[var(--surface-card-inset)] border border-[var(--border-sand)] caption-2 text-[var(--text-alert)]"
          >
            {probeError}
          </div>
        )}

        {healthProbeResult ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between caption-4 font-mono text-[var(--text-muted)]">
              <span>{healthProbeResult.endpoint}</span>
              <span>Checked {healthProbeResult.checkedAt.slice(11, 19)} UTC</span>
            </div>
            <pre className="p-4 bg-[var(--surface-card-inset)] text-[var(--text-primary)] border border-[var(--border-subtle)] rounded-lg caption-2 font-mono whitespace-pre-wrap break-words">
              {JSON.stringify(healthProbeResult.payload, null, 2)}
            </pre>
          </div>
        ) : (
          !probeError && (
            <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg caption-2 text-[var(--text-secondary)]">
              Run a status check above to verify backend API and database readiness.
            </div>
          )
        )}
      </div>
    </div>
  );
};
