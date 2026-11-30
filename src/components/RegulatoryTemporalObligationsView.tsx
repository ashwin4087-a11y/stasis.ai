import React, { useState } from 'react';
import {
  RegulatoryChangeEvent,
  StatutoryObligation,
  TemporalSnapshot,
} from '../types/stasis';
import {
  ViewPreviewState,
  WorkspaceStateToolbar,
  WorkspaceSkeleton,
  WorkspaceEmptyState,
  WorkspaceErrorState,
  getDocumentVersionById,
} from './shared/WorkspaceStates';
import { WarningCircle } from '@phosphor-icons/react';

interface RegulatoryTemporalObligationsViewProps {
  regulatoryChanges: RegulatoryChangeEvent[];
  obligations: StatutoryObligation[];
  temporalSnapshots: TemporalSnapshot[];
  onUpdateObligationsWithAudit: (
    auditResults: {
      obligationId: string;
      status:
        | 'Potential Gap Identified'
        | 'Aligned in Provided Policy'
        | 'Not Found in Provided Policy';
      policyExcerpt: string;
      gapExplanation: string;
    }[]
  ) => void;
}

export const RegulatoryTemporalObligationsView: React.FC<
  RegulatoryTemporalObligationsViewProps
> = ({
  regulatoryChanges,
  obligations,
  temporalSnapshots,
  onUpdateObligationsWithAudit,
}) => {
  const [viewState, setViewState] = useState<ViewPreviewState>('ready');
  const [activeSubTab, setActiveSubTab] = useState<
    'temporal' | 'changes' | 'obligations'
  >('temporal');
  const [pointInTimeDate, setPointInTimeDate] = useState<string>('2025-07-01');
  const [selectedSnapshotKey, setSelectedSnapshotKey] = useState<string>(
    temporalSnapshots[0]?.provisionKey || 'CW-RULE-51-1'
  );

  const [companyPolicyText, setCompanyPolicyText] = useState<string>(
    `ACME INDIA MANUFACTURING PVT. LTD. · HR & STATUTORY COMPLIANCE POLICY (2025)
1. Monthly Wage Cycle (Clause 4.2): Monthly salaries for all permanent and contractual employees shall be disbursed on or before the 10th calendar day of the succeeding month.
2. Termination Settlement (Clause 9.4): Where an employee is dismissed for misconduct, full and final wage dues shall be settled along with the subsequent month's payroll run (within 30 days).
3. Annual Labour Returns (Clause 11.1): The Central Compliance team shall file the unified annual return in Form IV on the Shram Suvidha Portal on or before April 25th every year.
4. Standing Orders (Clause 2.1): Certified Standing Orders shall be prepared for any factory unit once workforce headcount crosses 300 workers.`
  );
  const [isAuditing, setIsAuditing] = useState<boolean>(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const activeSnapshot =
    temporalSnapshots.find((s) => s.provisionKey === selectedSnapshotKey) ||
    temporalSnapshots[0];

  const getGoverningVersionOnDate = (
    snapshot: TemporalSnapshot,
    dateStr: string
  ) => {
    const inForceMatches = snapshot.timeline.filter((v) => {
      if (v.statusOnDate !== 'In Force') return false;
      const fromOk = dateStr >= v.effectiveFrom;
      const toOk = !v.effectiveTo || dateStr <= v.effectiveTo;
      return fromOk && toOk;
    });
    return inForceMatches[inForceMatches.length - 1] || null;
  };

  const governingVersion = activeSnapshot
    ? getGoverningVersionOnDate(activeSnapshot, pointInTimeDate)
    : null;

  const handleRunPolicyGapAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyPolicyText.trim()) {
      setAuditError(
        'Enter internal policy clauses before running the statutory obligation gap comparison.'
      );
      return;
    }
    setIsAuditing(true);
    setAuditError(null);
    try {
      const response = await fetch('/api/stasis/policy-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          policyText: companyPolicyText,
          obligations: obligations.map((o) => ({
            obligationId: o.id,
            title: o.title,
            applicabilityThreshold: o.applicabilityThreshold,
            deadline: o.deadline,
            sourceSection: o.sourceSection,
            verbatimText: o.verbatimText,
          })),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Policy gap analysis failed');
      }
      if (Array.isArray(data.results)) {
        onUpdateObligationsWithAudit(data.results);
      }
    } catch (err: any) {
      setAuditError(
        err.message ||
          'Policy gap audit could not be completed. Verify the policy input and retry.'
      );
    } finally {
      setIsAuditing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation for Capabilities 06, 03, and 05 */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div>
          <div className="caption-3 font-mono text-[var(--text-metadata)] mb-1">
            CAPABILITIES 03, 05 & 06 · TEMPORAL LEGAL REASONING, REGULATORY
            CHANGE & OBLIGATION INTELLIGENCE
          </div>
          <h1 className="heading-4 text-[var(--text-primary)]">
            Temporal point in time engine, regulatory diffs and compliance
            matrix.
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl">
          <button
            type="button"
            onClick={() => setActiveSubTab('temporal')}
            className={`button-xsm py-2 px-3 rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
              activeSubTab === 'temporal'
                ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border border-[var(--border-sand)]/30'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-card-inset)]'
            }`}
          >
            06. Temporal legal reasoning
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('changes')}
            className={`button-xsm py-2 px-3 rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
              activeSubTab === 'changes'
                ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border border-[var(--border-sand)]/30'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-card-inset)]'
            }`}
          >
            03. Regulatory change intelligence
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('obligations')}
            className={`button-xsm py-2 px-3 rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
              activeSubTab === 'obligations'
                ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border border-[var(--border-sand)]/30'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-card-inset)]'
            }`}
          >
            05. Obligation & policy audit
          </button>
        </div>
      </div>

      <WorkspaceStateToolbar
        viewState={viewState}
        onChangeState={setViewState}
      />

      {viewState === 'loading' && <WorkspaceSkeleton variant="table-split" />}

      {viewState === 'empty' && (
        <WorkspaceEmptyState
          title="No temporal snapshots or regulatory notifications selected"
          description="Select an effective date and statutory provision to reconstruct the operative version in force on that date."
          actionLabel="Restore temporal timeline"
          onAction={() => {
            setPointInTimeDate('2025-07-01');
            setViewState('ready');
          }}
        />
      )}

      {viewState === 'error' && (
        <WorkspaceErrorState
          title="Temporal commencement range could not be resolved"
          explanation="A commencement notification referenced by the selected amendment is missing its effective date boundary in the local index."
          nextStep="Restore the verified timeline or inspect Notification S.O. 2891(E) in Document intelligence."
          onRetry={() => setViewState('ready')}
        />
      )}

      {viewState === 'ready' && (
        <>
          {/* TAB 1: 06. TEMPORAL LEGAL REASONING */}
          {activeSubTab === 'temporal' && (
            <div className="space-y-6">
              <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="caption-3 font-mono text-[var(--action-primary)]">
                      CORE DIFFERENTIATOR · PUBLICATION DATE ≠ COMMENCEMENT DATE
                    </div>
                    <h2 className="title-1 text-[var(--text-primary)] mt-1">
                      Reconstruct operative legal position as of date D
                    </h2>
                  </div>

                  {/* Quick Date Preset Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { date: '2024-05-01', label: 'May 2024 (Original Rule)' },
                      {
                        date: '2025-07-01',
                        label:
                          'July 2025 (Amendment published, not commenced)',
                      },
                      {
                        date: '2025-09-15',
                        label: 'Sept 2025 (Post commencement S.O. 2891(E))',
                      },
                    ].map((preset) => (
                      <button
                        key={preset.date}
                        type="button"
                        onClick={() => setPointInTimeDate(preset.date)}
                        className={`button-xsm py-2 px-3 font-mono rounded-lg border active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
                          pointInTimeDate === preset.date
                            ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border-[var(--action-primary)]'
                            : 'bg-[var(--surface-card-inset)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--text-metadata)]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                    <input
                      type="date"
                      value={pointInTimeDate}
                      onChange={(e) => setPointInTimeDate(e.target.value)}
                      aria-label="Select point in time query date"
                      className="py-2 px-3 caption-2 font-mono bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
                    />
                  </div>
                </div>

                {/* Provision Selector */}
                <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-[var(--border-subtle)]">
                  {temporalSnapshots.map((snap) => (
                    <button
                      key={snap.provisionKey}
                      type="button"
                      onClick={() => setSelectedSnapshotKey(snap.provisionKey)}
                      className={`button-xsm py-2 px-3 rounded-lg border active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
                        selectedSnapshotKey === snap.provisionKey
                          ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border-[var(--border-sand)]/40'
                          : 'bg-[var(--surface-card-inset)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                      }`}
                    >
                      {snap.title} · {snap.parentInstrument}
                    </button>
                  ))}
                </div>
              </div>

              {/* Governing Provision Result Box on Date D */}
              <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-forest)] rounded-3xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="caption-3 font-mono text-[var(--text-secondary)]">
                    OPERATIVE LEGAL POSITION AS OF {pointInTimeDate}
                  </div>
                  {governingVersion ? (
                    <span className="caption-3 font-mono text-[var(--text-secondary)]">
                      Document: {activeSnapshot.parentInstrument} · Version:{' '}
                      {governingVersion.versionId} · Section:{' '}
                      {activeSnapshot.title} · Page{' '}
                      {governingVersion.citationPage}
                    </span>
                  ) : (
                    <span className="caption-3 font-mono text-[var(--action-primary)]">
                      No provision in force on {pointInTimeDate}
                    </span>
                  )}
                </div>

                {governingVersion ? (
                  <>
                    <div className="title-2 text-[var(--text-primary)]">
                      Governing instrument: {governingVersion.triggerInstrument}{' '}
                      ({governingVersion.versionId})
                    </div>
                    <div className="p-4 bg-[var(--surface-card-inner)] border border-[var(--border-forest)] rounded-lg font-mono caption-2 text-[var(--text-secondary)]">
                      &ldquo;{governingVersion.consolidatedText}&rdquo;
                    </div>
                    <div className="flex flex-wrap items-center gap-4 caption-3 font-mono text-[var(--text-secondary)]">
                      <span>Published: {governingVersion.publicationDate}</span>
                      <span>·</span>
                      <span>
                        Commenced:{' '}
                        {governingVersion.commencementDate || 'Pending'}
                      </span>
                      <span>·</span>
                      <span>
                        Valid range: [{governingVersion.effectiveFrom},{' '}
                        {governingVersion.effectiveTo || '∞'})
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="body-6 text-[var(--text-secondary)]">
                    As of {pointInTimeDate}, this provision had not yet entered
                    into force.
                  </p>
                )}
              </div>

              {/* Full Version Timeline History */}
              {activeSnapshot && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {activeSnapshot.timeline.map((ver) => {
                    const isGoverning =
                      governingVersion?.versionId === ver.versionId;
                    return (
                      <div
                        key={ver.versionId}
                        className={`p-6 rounded-3xl border space-y-3 ${
                          isGoverning
                            ? 'bg-[var(--surface-card-elevated)] border-[var(--action-primary)]'
                            : 'bg-[var(--surface-card)] border-[var(--border-card)]'
                        }`}
                      >
                        <div className="flex items-center justify-between caption-3 font-mono">
                          <span className="text-[var(--text-primary)]">
                            {ver.versionId} · Page {ver.citationPage}
                          </span>
                          <span
                            className={
                              ver.statusOnDate === 'In Force'
                                ? 'text-[var(--text-metadata)]'
                                : 'text-[var(--action-primary)]'
                            }
                          >
                            {ver.statusOnDate}
                          </span>
                        </div>
                        <div className="caption-4 font-mono text-[var(--text-secondary)]">
                          Instrument: {ver.triggerInstrument}
                        </div>
                        <div className="caption-4 font-mono text-[var(--text-muted)]">
                          Pub: {ver.publicationDate} · Comm:{' '}
                          {ver.commencementDate || 'Not commenced'}
                        </div>
                        {ver.amendmentInstruction && (
                          <div className="caption-3 font-mono text-[var(--action-primary)]">
                            <strong>Event:</strong> {ver.amendmentInstruction}
                          </div>
                        )}
                        <div className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg font-mono caption-4 text-[var(--text-secondary)]">
                          &ldquo;{ver.consolidatedText}&rdquo;
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: 03. REGULATORY CHANGE INTELLIGENCE */}
          {activeSubTab === 'changes' && (
            <div className="space-y-4">
              {regulatoryChanges.map((change) => {
                const verInfo = getDocumentVersionById(change.instrumentId);
                return (
                  <div
                    key={change.id}
                    className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-4 border-b border-[var(--border-subtle)]">
                      <div>
                        <div className="caption-3 font-mono text-[var(--action-primary)]">
                          {change.id} · {change.changeCategory} ·{' '}
                          {change.instrumentId} · {verInfo.version} · Page{' '}
                          {change.pageCitation}
                        </div>
                        <h2 className="title-1 text-[var(--text-primary)] mt-1">
                          {change.instrumentTitle}
                        </h2>
                      </div>
                      <div className="caption-3 font-mono text-[var(--text-secondary)]">
                        Published: {change.publicationDate} · Effective:{' '}
                        <strong className="text-[var(--text-metadata)]">
                          {change.effectiveDate}
                        </strong>
                      </div>
                    </div>

                    <div className="caption-2 text-[var(--text-secondary)]">
                      <strong className="text-[var(--text-primary)]">
                        Affected establishments and entities:
                      </strong>{' '}
                      {change.affectedEntities.join(', ')}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-2">
                        <div className="caption-3 font-mono text-[var(--text-metadata)]">
                          PREVIOUS REQUIREMENT ({change.previousInstrumentTitle}{' '}
                          · {change.previousSection})
                        </div>
                        <p className="body-6 text-[var(--text-primary)]">
                          {change.previousRequirement}
                        </p>
                        <div className="caption-4 font-mono text-[var(--text-secondary)] pt-1">
                          Verbatim old: &ldquo;{change.verbatimDiffOld}&rdquo;
                        </div>
                      </div>

                      <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--action-primary)]/60 rounded-lg space-y-2">
                        <div className="caption-3 font-mono text-[var(--action-primary)]">
                          NEW REQUIREMENT ({change.instrumentId} ·{' '}
                          {verInfo.version} · Page {change.pageCitation})
                        </div>
                        <p className="body-6 text-[var(--text-primary)]">
                          {change.newRequirement}
                        </p>
                        <div className="caption-4 font-mono text-[var(--text-secondary)] pt-1">
                          Verbatim new: &ldquo;{change.verbatimDiffNew}&rdquo;
                        </div>
                      </div>
                    </div>

                    <div className="body-6 text-[var(--text-secondary)] pt-2 border-t border-[var(--border-subtle)]">
                      <strong className="text-[var(--text-primary)]">
                        Potential impact analysis:
                      </strong>{' '}
                      {change.impactSummary}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 3: 05. OBLIGATION & COMPLIANCE INTELLIGENCE */}
          {activeSubTab === 'obligations' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Statutory Obligations Matrix & Gap Results */}
              <div className="lg:col-span-7 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="title-2 text-[var(--text-primary)]">
                    Extracted statutory obligations and policy gap results
                  </h2>
                  <span className="caption-4 font-mono text-[var(--text-metadata)]">
                    No false reassurance rule: never certifies compliance
                  </span>
                </div>

                {obligations.map((obl) => (
                  <div
                    key={obl.id}
                    className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="caption-3 font-mono text-[var(--text-metadata)]">
                        {obl.id} · {obl.sourceInstrument} · Version v1.0 ·{' '}
                        {obl.sourceSection} · Page {obl.page}
                      </span>
                      {obl.policyComparisonResult && (
                        <span
                          className={`caption-3 font-mono ${
                            obl.policyComparisonResult.status ===
                            'Potential Gap Identified'
                              ? 'text-[var(--action-primary)]'
                              : obl.policyComparisonResult.status ===
                                'Not Found in Provided Policy'
                              ? 'text-[var(--text-muted)]'
                              : 'text-[var(--text-metadata)]'
                          }`}
                        >
                          {obl.policyComparisonResult.status}
                        </span>
                      )}
                    </div>

                    <h3 className="title-2 text-[var(--text-primary)]">{obl.title}</h3>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 caption-2 text-[var(--text-secondary)]">
                      <div>
                        <strong className="text-[var(--text-primary)]">Entity:</strong>{' '}
                        {obl.responsibleEntity}
                      </div>
                      <div>
                        <strong className="text-[var(--text-primary)]">Threshold:</strong>{' '}
                        {obl.applicabilityThreshold}
                      </div>
                      <div>
                        <strong className="text-[var(--text-primary)]">Deadline:</strong>{' '}
                        <span className="font-mono text-[var(--text-metadata)]">
                          {obl.deadline}
                        </span>
                      </div>
                    </div>

                    <div className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg font-mono caption-4 text-[var(--text-secondary)]">
                      Statutory text ({obl.sourceInstrument},{' '}
                      {obl.sourceSection}, page {obl.page}): &ldquo;
                      {obl.verbatimText}&rdquo;
                    </div>

                    {obl.policyComparisonResult && (
                      <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-1.5 caption-2">
                        {obl.policyComparisonResult.policyExcerpt && (
                          <div className="font-mono caption-4 text-[var(--text-metadata)]">
                            Matched policy clause: &ldquo;
                            {obl.policyComparisonResult.policyExcerpt}&rdquo;
                          </div>
                        )}
                        <div className="text-[var(--text-secondary)]">
                          <strong className="text-[var(--text-primary)]">
                            Gap assessment:
                          </strong>{' '}
                          {obl.policyComparisonResult.gapExplanation}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Live Company Policy Gap Analyzer */}
              <form
                onSubmit={handleRunPolicyGapAudit}
                className="lg:col-span-5 p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4 h-fit"
              >
                <div>
                  <div className="caption-3 font-mono text-[var(--action-primary)]">
                    POLICY VS LAW GAP AUDITOR (CAPABILITY 05)
                  </div>
                  <h2 className="title-1 text-[var(--text-primary)] mt-1">
                    Compare company HR policy against statutory obligations
                  </h2>
                  <p className="caption-2 text-[var(--text-secondary)] mt-1">
                    Paste internal company payroll or standing order policies
                    below to identify potential deadline or threshold
                    discrepancies.
                  </p>
                </div>

                <label htmlFor="company-policy-textarea" className="sr-only">
                  Company HR policy text
                </label>
                <textarea
                  id="company-policy-textarea"
                  rows={10}
                  value={companyPolicyText}
                  onChange={(e) => setCompanyPolicyText(e.target.value)}
                  className="w-full p-3 caption-2 font-mono bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
                />

                {isAuditing && (
                  <div
                    role="status"
                    className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-2 animate-pulse"
                  >
                    <div className="h-3 w-48 bg-[var(--border-subtle)] rounded-sm" />
                    <div className="h-3 w-64 bg-[var(--border-card)] rounded-sm" />
                  </div>
                )}

                {auditError && (
                  <div
                    role="alert"
                    className="p-3 bg-[var(--surface-card-inset)] border border-[var(--action-primary)] rounded-lg flex items-center gap-2 caption-2 text-[var(--action-primary)]"
                  >
                    <WarningCircle size={16} className="shrink-0" />
                    <span>{auditError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isAuditing}
                  className="w-full button-sm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 disabled:opacity-50 rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                >
                  {isAuditing
                    ? 'Auditing policy against statutory corpus...'
                    : 'Run live policy vs law gap audit'}
                </button>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
};
