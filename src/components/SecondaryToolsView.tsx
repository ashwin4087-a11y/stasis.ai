import React, { useState } from 'react';
import {
  CheckCircle,
  FlowArrow,
  ListChecks,
  ShieldCheck,
  WarningCircle,
} from '@phosphor-icons/react';
import { stasisApi } from '../lib/api';
import {
  LegalClaim,
  LegalDocument,
  RegulatoryChangeEvent,
  ResearchCollection,
  StatutoryObligation,
  TemporalSnapshot,
} from '../types/stasis';
import { CopilotAndAgentsView } from './CopilotAndAgentsView';
import { RegulatoryTemporalObligationsView } from './RegulatoryTemporalObligationsView';

interface SecondaryToolsViewProps {
  documents: LegalDocument[];
  collections: ResearchCollection[];
  activeCollectionId: string | null;
  onSelectCollection: (collectionId: string | null) => void;
  liveClaims: LegalClaim[];
  sampleClaims: LegalClaim[];
  onAddClaim: (claim: LegalClaim) => void;
  obligations: StatutoryObligation[];
  regulatoryChanges: RegulatoryChangeEvent[];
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

export const SecondaryToolsView: React.FC<SecondaryToolsViewProps> = ({
  documents,
  collections,
  activeCollectionId,
  onSelectCollection,
  liveClaims,
  sampleClaims,
  onAddClaim,
  obligations,
  regulatoryChanges,
  temporalSnapshots,
  onUpdateObligationsWithAudit,
}) => {
  const [activeTool, setActiveTool] = useState<'audit' | 'claims' | 'workflow'>(
    'audit'
  );
  const [showSampleClaims, setShowSampleClaims] = useState<boolean>(false);

  const [extractText, setExtractText] = useState<string>('');
  const [extractSection, setExtractSection] = useState<string>('Section 1');
  const [extractDocTitle, setExtractDocTitle] = useState<string>('');
  const [extractPage, setExtractPage] = useState<number>(1);
  const [extractJurisdiction, setExtractJurisdiction] =
    useState<string>('Central');
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [lastExtractedVerified, setLastExtractedVerified] = useState<
    boolean | null
  >(null);

  const visibleClaims = showSampleClaims
    ? [...liveClaims, ...sampleClaims]
    : liveClaims;

  const handleLoadSampleClaimInput = () => {
    setExtractDocTitle(
      'Occupational Safety, Health and Working Conditions Code, 2020'
    );
    setExtractJurisdiction('Central (India)');
    setExtractSection('Section 22(1)');
    setExtractPage(19);
    setExtractText(
      'Every employer of an industrial establishment in which two hundred and fifty or more workers are ordinarily employed shall constitute a Safety Committee within 60 days of notification, provided that mines regulated under the Mines Act shall be exempt.'
    );
    setExtractError(null);
  };

  const handleRunLiveExtraction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extractText.trim()) {
      setLastExtractedVerified(null);
      setExtractError(
        'Enter provision text before running structured claim extraction.'
      );
      return;
    }
    setIsExtracting(true);
    setExtractError(null);
    setLastExtractedVerified(null);

    try {
      const data = await stasisApi.extractClaim({
        documentTitle: extractDocTitle.trim() || 'Supplied Instrument',
        section: extractSection.trim() || 'Section 1',
        page: Math.max(1, extractPage || 1),
        rawText: extractText,
        jurisdiction: extractJurisdiction.trim() || 'Unspecified',
      });

      const newClaim: LegalClaim = {
        id: `CLM-${100 + liveClaims.length + 1}`,
        subject: data.subject,
        action: data.action,
        object: data.object,
        modality: data.modality as LegalClaim['modality'],
        timeConstraint: data.timeConstraint ?? undefined,
        conditions: data.conditions,
        exceptions: data.exceptions,
        numericalValues: data.numericalValues,
        jurisdiction: extractJurisdiction.trim() || 'Unspecified',
        applicableEntities: data.applicableEntities || [data.subject],
        source: {
          documentId: 'USER-SUPPLIED',
          documentTitle: extractDocTitle.trim() || 'Supplied Instrument',
          version: 'Session input',
          section: extractSection.trim() || 'Section 1',
          page: Math.max(1, extractPage || 1),
          text: data.verbatimQuote,
        },
      };

      onAddClaim(newClaim);
      setLastExtractedVerified(Boolean(data.verbatimVerified));
    } catch (err: any) {
      setExtractError(
        err.message ||
          'Structured claim extraction failed. Verify the input text and retry.'
      );
    } finally {
      setIsExtracting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Secondary Tools Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
        <div>
          <h1 className="heading-4 text-[var(--text-primary)]">Legal Tools</h1>
          <p className="body-6 text-[var(--text-secondary)] mt-0.5">
            Specialist compliance and extraction modules kept separate from the primary research workflow.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTool('audit')}
            className={`button-xsm py-1.5 px-3 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTool === 'audit'
                ? 'bg-[var(--action-primary)] text-[var(--text-on-dark)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-card-inset)]'
            }`}
          >
            <ShieldCheck size={14} />
            <span>Policy Audit</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('claims')}
            className={`button-xsm py-1.5 px-3 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTool === 'claims'
                ? 'bg-[var(--action-primary)] text-[var(--text-on-dark)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-card-inset)]'
            }`}
          >
            <ListChecks size={14} />
            <span>Claim Extractor</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('workflow')}
            className={`button-xsm py-1.5 px-3 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTool === 'workflow'
                ? 'bg-[var(--action-primary)] text-[var(--text-on-dark)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-card-inset)]'
            }`}
          >
            <FlowArrow size={14} />
            <span>Workflow Draft</span>
          </button>
        </div>
      </div>

      {activeTool === 'audit' && (
        <RegulatoryTemporalObligationsView
          regulatoryChanges={regulatoryChanges}
          obligations={obligations}
          temporalSnapshots={temporalSnapshots}
          onUpdateObligationsWithAudit={onUpdateObligationsWithAudit}
        />
      )}

      {activeTool === 'claims' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleRunLiveExtraction}
            className="lg:col-span-5 p-5 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="title-3 text-[var(--text-primary)]">
                Extract claim
              </h2>
              <button
                type="button"
                onClick={handleLoadSampleClaimInput}
                className="caption-4 font-mono py-1 px-2 rounded-md bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Load sample text
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="extract-doc-title"
                  className="block caption-2 text-[var(--text-secondary)] mb-1"
                >
                  Instrument title
                </label>
                <input
                  id="extract-doc-title"
                  type="text"
                  value={extractDocTitle}
                  onChange={(e) => setExtractDocTitle(e.target.value)}
                  placeholder="e.g. Safety Code 2020"
                  className="w-full py-2 px-3 caption-2 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label
                  htmlFor="extract-jurisdiction"
                  className="block caption-2 text-[var(--text-secondary)] mb-1"
                >
                  Jurisdiction
                </label>
                <input
                  id="extract-jurisdiction"
                  type="text"
                  value={extractJurisdiction}
                  onChange={(e) => setExtractJurisdiction(e.target.value)}
                  className="w-full py-2 px-3 caption-2 font-mono bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="extract-section"
                  className="block caption-2 text-[var(--text-secondary)] mb-1"
                >
                  Section
                </label>
                <input
                  id="extract-section"
                  type="text"
                  value={extractSection}
                  onChange={(e) => setExtractSection(e.target.value)}
                  className="w-full py-2 px-3 caption-2 font-mono bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label
                  htmlFor="extract-page"
                  className="block caption-2 text-[var(--text-secondary)] mb-1"
                >
                  Page
                </label>
                <input
                  id="extract-page"
                  type="number"
                  value={extractPage}
                  onChange={(e) => setExtractPage(Number(e.target.value))}
                  className="w-full py-2 px-3 caption-2 font-mono bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="extract-raw-text"
                className="block caption-2 text-[var(--text-secondary)] mb-1"
              >
                Source passage text
              </label>
              <textarea
                id="extract-raw-text"
                rows={4}
                value={extractText}
                onChange={(e) => setExtractText(e.target.value)}
                placeholder="Paste a statutory clause or provision passage..."
                className="w-full p-3 caption-2 font-mono bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
              />
            </div>

            {isExtracting && (
              <div
                role="status"
                className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg caption-2 text-[var(--text-secondary)]"
              >
                Extracting claim...
              </div>
            )}

            {extractError && (
              <div
                role="alert"
                className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-sand)] rounded-lg flex items-center gap-2 caption-2 text-[var(--text-alert)]"
              >
                <WarningCircle size={16} className="shrink-0" />
                <span>{extractError}</span>
              </div>
            )}

            {lastExtractedVerified !== null && (
              <div
                role="status"
                className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-sand)] rounded-lg flex items-center gap-2 caption-2 font-mono text-[var(--text-metadata)]"
              >
                <CheckCircle size={16} className="shrink-0" />
                <span>
                  Schema validated and verbatim source substring verified on page {extractPage}.
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={isExtracting}
              className="w-full button-sm py-2 px-3 text-[var(--text-on-dark)] bg-[var(--action-primary)] hover:bg-[var(--surface-forest-elevated)] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {isExtracting ? 'Extracting...' : 'Extract claim'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="title-3 text-[var(--text-primary)]">
                Extracted claims ({liveClaims.length} session
                {showSampleClaims ? ` · ${sampleClaims.length} sample` : ''})
              </h2>
              <button
                type="button"
                onClick={() => setShowSampleClaims((prev) => !prev)}
                className="button-xsm py-1 px-2.5 rounded-lg bg-[var(--surface-card)] border border-[var(--border-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {showSampleClaims
                  ? 'Hide sample claims'
                  : `Show sample claims (${sampleClaims.length})`}
              </button>
            </div>

            {visibleClaims.length === 0 ? (
              <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl caption-2 text-[var(--text-secondary)]">
                No session claims extracted yet. Submit a passage on the left or toggle sample claims to view illustrative examples.
              </div>
            ) : (
              <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                {visibleClaims.map((claim) => {
                  const isLive = claim.source.documentId === 'USER-SUPPLIED';
                  return (
                    <div
                      key={claim.id}
                      className="p-4 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 caption-4 font-mono">
                        <span className="inline-flex items-center gap-2 text-[var(--text-metadata)]">
                          <span
                            className={`px-2 py-0.5 rounded border ${
                              isLive
                                ? 'bg-[var(--action-primary)] text-[var(--text-on-dark)] border-[var(--action-primary)]'
                                : 'bg-[var(--surface-card-inset)] text-[var(--text-secondary)] border-[var(--border-sand)]'
                            }`}
                          >
                            {isLive ? 'SESSION' : 'SAMPLE DATA'}
                          </span>
                          <span>
                            {claim.id} · {claim.modality.toUpperCase()}
                          </span>
                        </span>
                        <span className="text-[var(--text-secondary)]">
                          {claim.source.documentTitle} · {claim.source.section} · p.{claim.source.page}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 caption-2">
                        <div>
                          <span className="text-[var(--text-muted)]">Subject:</span>{' '}
                          <strong className="text-[var(--text-primary)]">{claim.subject}</strong>
                        </div>
                        <div>
                          <span className="text-[var(--text-muted)]">Action:</span>{' '}
                          <strong className="text-[var(--text-primary)]">{claim.action}</strong>
                        </div>
                        <div>
                          <span className="text-[var(--text-muted)]">Object:</span>{' '}
                          <strong className="text-[var(--text-primary)]">{claim.object}</strong>
                        </div>
                      </div>

                      {claim.timeConstraint && (
                        <div className="caption-3 font-mono text-[var(--text-metadata)]">
                          Deadline: {claim.timeConstraint.value} {claim.timeConstraint.unit} · Trigger:{' '}
                          {claim.timeConstraint.trigger}
                        </div>
                      )}

                      {claim.exceptions.length > 0 && (
                        <div className="caption-2 text-[var(--text-secondary)]">
                          <strong className="text-[var(--text-primary)]">Exceptions:</strong>{' '}
                          {claim.exceptions.join('; ')}
                        </div>
                      )}

                      <div className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg font-mono caption-4 text-[var(--text-secondary)]">
                        Verbatim source ({claim.source.documentTitle}, {claim.source.section}, page{' '}
                        {claim.source.page}): &ldquo;{claim.source.text}&rdquo;
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTool === 'workflow' && (
        <div className="rounded-xl border border-[var(--border-card)] overflow-hidden bg-[var(--surface-page)]">
          <CopilotAndAgentsView
            key="tools-workflow"
            initialMode="agents"
            hideHeaderModeSwitch
            documents={documents}
            collections={collections}
            activeCollectionId={activeCollectionId}
            onSelectCollection={onSelectCollection}
          />
        </div>
      )}
    </div>
  );
};
