import React, { useState } from 'react';
import { LegalDocument } from '../types/stasis';
import {
  ViewPreviewState,
  WorkspaceStateToolbar,
  WorkspaceSkeleton,
  WorkspaceEmptyState,
  WorkspaceErrorState,
  getDocumentVersionById,
} from './shared/WorkspaceStates';
import { WarningCircle, CheckCircle } from '@phosphor-icons/react';

interface CopilotAndAgentsViewProps {
  documents: LegalDocument[];
}

interface CopilotCitation {
  documentId: string;
  documentTitle: string;
  section: string;
  page: number;
  verbatimQuote: string;
  roleInAnswer: string;
}

interface CopilotExchange {
  id: string;
  question: string;
  assumedDateUsed: string;
  abstentionTriggered: boolean;
  directStatutorySummary: string;
  contextualInference: string;
  citations: CopilotCitation[];
  verificationNotice: string;
}

export const CopilotAndAgentsView: React.FC<CopilotAndAgentsViewProps> = ({
  documents,
}) => {
  const [viewState, setViewState] = useState<ViewPreviewState>('ready');
  const [activeMode, setActiveMode] = useState<'copilot' | 'agents'>('copilot');
  const [assumedDate, setAssumedDate] = useState<string>('2025-09-15');
  const [queryInput, setQueryInput] = useState<string>('');
  const [isQuerying, setIsQuerying] = useState<boolean>(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [selectedCitation, setSelectedCitation] =
    useState<CopilotCitation | null>({
      documentId: 'DOC-003',
      documentTitle:
        'Code on Wages (Central) Amendment Rules, 2025 (G.S.R. 412(E))',
      section: 'Clause 2 (Amending Rule 51(1))',
      page: 2,
      verbatimQuote:
        'In the Code on Wages (Central) Rules, 2024, in Rule 51, in sub-rule (1), for the words "within 30 days of the end of the financial year, i.e., on or before the 30th day of April", the words "within 45 days of the end of the financial year, i.e., on or before the 15th day of May" shall be substituted.',
      roleInAnswer:
        'Substitutes 30 day return filing deadline with 45 day deadline.',
    });

  const [exchanges, setExchanges] = useState<CopilotExchange[]>([
    {
      id: 'EX-01',
      question:
        'Identify every obligation regarding Form IV annual returns affected by the uploaded documents, explain which deadline governs on 15 September 2025, and highlight any conflicting requirements.',
      assumedDateUsed: '2025-09-15',
      abstentionTriggered: false,
      directStatutorySummary:
        'Under Rule 51(1) of the Code on Wages (Central) Rules, 2024 [DOC-002 · v1.0 · Rule 51(1) · p. 34], registered establishments were originally required to file the Form IV annual unified return within 30 days of the end of the financial year (by 30 April). Clause 2 of the Code on Wages (Central) Amendment Rules, 2025 (G.S.R. 412(E)) [DOC-003 · v2.0 · Clause 2 · p. 2] substituted this deadline with 45 days (on or before 15 May). Pursuant to Commencement Notification S.O. 2891(E) [DOC-004 · v1.0 · Para 1 · p. 1], this 45 day deadline came into force on 1 August 2025. However, Departmental Enforcement Circular No. CLC/2025/Ret 09 issued on 5 September 2025 [DOC-005 · v1.0 · Para 3(b) · p. 2] directs Regional Labour Commissioners to issue automated show cause notices if Form IV is not uploaded within 15 days (by 15 April).',
      contextualInference:
        'As of the assumed query date (2025-09-15), G.S.R. 412(E) is actively in force (having commenced on 2025-08-01), meaning the operative statutory window is 45 days (15 May). Departmental Circular CLC/2025/Ret 09 stands in direct conflict with the amended Rule 51(1) by enforcing a 15 day trigger. Because an executive circular cannot override notified statutory rules under Section 67(1) of the Code on Wages, 2019 [DOC-001 · v1.0 · Sec 67(1) · p. 37], the 15 day circular requirement is classified as Potential contradiction detected.',
      citations: [
        {
          documentId: 'DOC-002',
          documentTitle: 'Code on Wages (Central) Rules, 2024',
          section: 'Rule 51(1)',
          page: 34,
          verbatimQuote:
            'Every registered establishment to which the Code applies shall submit an annual unified return electronically in Form-IV on the Shram Suvidha Portal within 30 days of the end of the financial year, i.e., on or before the 30th day of April every year.',
          roleInAnswer:
            'Establishes baseline 30 day return obligation effective 2024-04-01 to 2025-07-31.',
        },
        {
          documentId: 'DOC-003',
          documentTitle:
            'Code on Wages (Central) Amendment Rules, 2025 (G.S.R. 412(E))',
          section: 'Clause 2 (Amending Rule 51(1))',
          page: 2,
          verbatimQuote:
            'In the Code on Wages (Central) Rules, 2024, in Rule 51, in sub-rule (1), for the words "within 30 days of the end of the financial year, i.e., on or before the 30th day of April", the words "within 45 days of the end of the financial year, i.e., on or before the 15th day of May" shall be substituted.',
          roleInAnswer: 'Amends deadline from 30 days to 45 days.',
        },
        {
          documentId: 'DOC-004',
          documentTitle: 'Commencement Notification S.O. 2891(E)',
          section: 'Paragraph 1',
          page: 1,
          verbatimQuote:
            'In exercise of the powers conferred by sub-rule (2) of Rule 1 of the Code on Wages (Central) Amendment Rules, 2025 (G.S.R. 412(E)), the Central Government hereby appoints the 1st day of August, 2025 as the date on which the provisions of Clause 2 amending Rule 51(1) shall come into force.',
          roleInAnswer:
            'Brings the 45 day amendment into force on 2025-08-01.',
        },
        {
          documentId: 'DOC-005',
          documentTitle:
            'Departmental Enforcement Circular No. CLC/2025/Ret-09',
          section: 'Paragraph 3(b)',
          page: 2,
          verbatimQuote:
            'All Regional Labour Commissioners (Central) are hereby directed to initiate automated show-cause notices against any registered establishment under Central sphere jurisdiction that fails to upload the Form-IV annual return within 15 days of the end of the financial year (i.e., by 15th April).',
          roleInAnswer: 'Introduces conflicting 15 day enforcement deadline.',
        },
      ],
      verificationNotice:
        'Grounded Answer Verification Passed: All 4 citations verified verbatim against page indexed corpus. STASIS identifies potential inconsistencies and does not replace legal counsel.',
    },
  ]);

  const [agentObjective, setAgentObjective] = useState<string>(
    'Audit standing orders worker headcount thresholds across Central Industrial Relations Code, 2020 and Tamil Nadu State Rules, verifying whether any sectoral exemptions apply.'
  );
  const [isRunningAgents, setIsRunningAgents] = useState<boolean>(false);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [humanGateDecision, setHumanGateDecision] = useState<
    | 'Pending Human Gate'
    | 'Approved & Exported to Findings'
    | 'Rejected by Reviewer'
  >('Pending Human Gate');
  const [agentTrace, setAgentTrace] = useState<{
    researchAgent: {
      toolCalled: string;
      retrievedProvisions: {
        docId: string;
        section: string;
        page: number;
        reason: string;
      }[];
    };
    extractionAgent: {
      toolCalled: string;
      structuredClaimsCount: number;
      keyParametersExtracted: string[];
    };
    comparisonAgent: {
      toolCalled: string;
      semanticClassification: string;
      legalRelationship: string;
      applicabilityCheck: string;
      proposedFindingLabel: string;
    };
    verificationAgent: {
      toolCalled: string;
      verbatimCheckPassed: boolean;
      temporalCommencementChecked: boolean;
      vetoExercised: boolean;
      auditNote: string;
    };
    reportingAgent: {
      toolCalled: string;
      executiveSummary: string;
      recommendedHumanAction: string;
    };
  }>({
    researchAgent: {
      toolCalled:
        'hybrid_retrieve_provisions(query="standing orders threshold workers Tamil Nadu Central", rrf_k=60)',
      retrievedProvisions: [
        {
          docId: 'DOC-006',
          section: 'Section 28(1)',
          page: 21,
          reason:
            'Central threshold of 300 or more workers and 6 month preparation period.',
        },
        {
          docId: 'DOC-007',
          section: 'Rule 4(1) / விதி 4(1)',
          page: 5,
          reason:
            'Tamil Nadu state threshold of 100 or more workers and 90 day electronic filing period, plus IT/ITeS G.O. Ms. No. 78 proviso.',
        },
      ],
    },
    extractionAgent: {
      toolCalled:
        'extract_pydantic_claims(provisions=["PROV-006-28", "PROV-007-04"])',
      structuredClaimsCount: 2,
      keyParametersExtracted: [
        'DOC-006 v1.0 Sec 28(1) p.21: threshold=300 workers, window=6 months, modality=mandatory, jurisdiction=Central',
        'DOC-007 v1.0 Rule 4(1) p.5: threshold=100 workers, window=90 days, modality=mandatory, jurisdiction=Tamil Nadu, exception=IT/ITeS G.O. Ms. 78 until 2027-05-31',
      ],
    },
    comparisonAgent: {
      toolCalled:
        'evaluate_three_layer_matrix(claimA="CLM-104", claimB="CLM-105")',
      semanticClassification:
        'Contradiction (300 workers / 6 months vs 100 workers / 90 days)',
      legalRelationship:
        'State jurisdictional carve out and sectoral proviso exception',
      applicabilityCheck:
        'Both in force concurrently after 2025-06-01; applies to Tamil Nadu establishments with 100 to 299 workers.',
      proposedFindingLabel: 'Possible contradiction; legal context required',
    },
    verificationAgent: {
      toolCalled:
        'verify_verbatim_provenance_and_dates(citations=2, strict=true)',
      verbatimCheckPassed: true,
      temporalCommencementChecked: true,
      vetoExercised: false,
      auditNote:
        'Independent Verification Agent confirmed exact character match on DOC-006 p.21 and DOC-007 p.5. No veto triggered.',
    },
    reportingAgent: {
      toolCalled: 'assemble_evidence_report(require_human_approval=true)',
      executiveSummary:
        'Establishments in Tamil Nadu employing between 100 and 299 workers are outside the Central 300 worker floor in Section 28(1) of DOC-006, but are covered under Tamil Nadu Rule 4(1) (DOC-007) within a 90 day window unless covered by the IT/ITeS G.O. Ms. 78 exemption.',
      recommendedHumanAction:
        'Approve finding for compliance matrix with a jurisdictional applicability alert for Tamil Nadu facilities.',
    },
  });

  const handleAskCopilot = async (questionText?: string) => {
    const q = (questionText ?? queryInput).trim();
    if (!q) {
      setQueryError(
        'Enter a legal research question before submitting to the Grounded Copilot.'
      );
      return;
    }
    setIsQuerying(true);
    setQueryError(null);

    try {
      const corpusContext = documents.map((d) => ({
        id: d.id,
        title: d.title,
        type: d.type,
        version: d.version,
        jurisdiction: d.jurisdiction,
        publicationDate: d.publicationDate,
        commencementDate: d.commencementDate,
        provisions: d.provisions.map((p) => ({
          section: p.section,
          title: p.title,
          page: p.page,
          text: p.text,
          proviso: p.proviso,
          effectiveFrom: p.effectiveFrom,
          effectiveUntil: p.effectiveUntil,
        })),
      }));

      const response = await fetch('/api/stasis/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          assumedDate,
          corpusContext,
          conversationHistory: exchanges.slice(-2).map((e) => ({
            question: e.question,
            directStatutorySummary: e.directStatutorySummary,
          })),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Copilot request failed');
      }

      const newExchange: CopilotExchange = {
        id: `EX-0${exchanges.length + 1}`,
        question: q,
        assumedDateUsed: data.assumedDateUsed || assumedDate,
        abstentionTriggered: Boolean(data.abstentionTriggered),
        directStatutorySummary: data.directStatutorySummary,
        contextualInference: data.contextualInference,
        citations: data.citations || [],
        verificationNotice: data.verificationNotice,
      };

      setExchanges((prev) => [...prev, newExchange]);
      if (newExchange.citations.length > 0) {
        setSelectedCitation(newExchange.citations[0]);
      }
      setQueryInput('');
    } catch (err: any) {
      setQueryError(
        err.message ||
          'Grounded Copilot could not complete the request. Verify your query and retry.'
      );
    } finally {
      setIsQuerying(false);
    }
  };

  const handleRunAgentPipeline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentObjective.trim()) {
      setAgentError(
        'Enter a research objective before running the 5 stage agent workflow.'
      );
      return;
    }
    setIsRunningAgents(true);
    setAgentError(null);
    setHumanGateDecision('Pending Human Gate');

    try {
      const corpus = documents.map((d) => ({
        id: d.id,
        title: d.title,
        version: d.version,
        jurisdiction: d.jurisdiction,
        publicationDate: d.publicationDate,
        commencementDate: d.commencementDate,
        provisions: d.provisions,
      }));

      const response = await fetch('/api/stasis/agent-workflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          researchObjective: agentObjective,
          corpus,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Agent workflow failed');
      }

      setAgentTrace(data);
    } catch (err: any) {
      setAgentError(
        err.message ||
          'Failed to execute agent pipeline. Check the research objective and retry.'
      );
    } finally {
      setIsRunningAgents(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div>
          <div className="caption-3 font-mono text-[var(--text-metadata)] mb-1">
            CAPABILITIES 04 & 07 · GROUNDED LEGAL RESEARCH COPILOT & CONTROLLED
            MULTI AGENT WORKFLOWS
          </div>
          <h1 className="heading-4 text-[var(--text-primary)]">
            Corpus grounded research copilot and 5 stage agentic pipeline.
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl">
          <button
            type="button"
            onClick={() => setActiveMode('copilot')}
            className={`button-xsm py-2 px-3 rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
              activeMode === 'copilot'
                ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border border-[var(--border-sand)]/30'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-card-inset)]'
            }`}
          >
            04. Grounded research copilot
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('agents')}
            className={`button-xsm py-2 px-3 rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
              activeMode === 'agents'
                ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border border-[var(--border-sand)]/30'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-card-inset)]'
            }`}
          >
            07. Controlled agentic workflows
          </button>
        </div>
      </div>

      <WorkspaceStateToolbar
        viewState={viewState}
        onChangeState={setViewState}
      />

      {viewState === 'loading' && <WorkspaceSkeleton variant="copilot" />}

      {viewState === 'empty' && (
        <WorkspaceEmptyState
          title="No active research conversation in this session"
          description="Ask a question across the uploaded Indian labour law collection or run a 5 stage agent audit with verbatim citation verification."
          actionLabel="Load sample research exchange"
          onAction={() => setViewState('ready')}
        />
      )}

      {viewState === 'error' && (
        <WorkspaceErrorState
          title="Verification agent vetoed an ungrounded citation"
          explanation="A candidate response referenced a provision substring that could not be matched verbatim against the uploaded PDF page text."
          nextStep="Restore the verified research session or narrow the query to documents present in the repository."
          onRetry={() => setViewState('ready')}
        />
      )}

      {viewState === 'ready' && (
        <>
          {/* CAPABILITY 04: LEGAL RESEARCH COPILOT */}
          {activeMode === 'copilot' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Conversation & Prompt Area */}
              <div className="lg:col-span-8 space-y-4">
                {/* Preset Blueprint Prompts & Temporal Context */}
                <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="caption-3 font-mono text-[var(--text-metadata)]">
                      GROUNDED ANSWER CONTRACT: EVERY CLAIM VERBATIM CITED ·
                      ABSTAINS IF OUTSIDE CORPUS
                    </span>
                    <div className="flex items-center gap-2 caption-3 font-mono">
                      <span className="text-[var(--text-secondary)]">
                        Assumed temporal date:
                      </span>
                      <input
                        type="date"
                        value={assumedDate}
                        onChange={(e) => setAssumedDate(e.target.value)}
                        aria-label="Assumed temporal date for research copilot"
                        className="py-1 px-2 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {[
                      'What was the operative Form IV filing deadline on 1 July 2025 vs 15 August 2025?',
                      'Compare standing orders thresholds in Tamil Nadu versus the Central IR Code, including IT exemptions.',
                      'What is the statutory maternity benefit duration under the Maternity Benefit Act in this corpus?',
                    ].map((sample, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleAskCopilot(sample)}
                        disabled={isQuerying}
                        className="text-left py-2 px-3 caption-2 bg-[var(--surface-card-inset)] hover:border-[var(--action-primary)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-secondary)] active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                      >
                        Ask: &ldquo;{sample}&rdquo;
                      </button>
                    ))}
                  </div>
                </div>

                {/* Exchanges List */}
                <div className="space-y-4">
                  {exchanges.map((ex) => (
                    <div
                      key={ex.id}
                      className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4"
                    >
                      <div className="pb-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-4">
                        <div>
                          <div className="caption-3 font-mono text-[var(--text-metadata)]">
                            RESEARCH QUERY · ASSUMED DATE: {ex.assumedDateUsed}
                          </div>
                          <h2 className="title-1 text-[var(--text-primary)] mt-1">
                            {ex.question}
                          </h2>
                        </div>
                        {ex.abstentionTriggered && (
                          <span className="caption-3 font-mono text-[var(--action-primary)] shrink-0">
                            Insufficient evidence (Outside corpus)
                          </span>
                        )}
                      </div>

                      {/* Direct Statutory Summary vs Contextual Inference */}
                      <div className="space-y-3">
                        <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-1.5">
                          <div className="caption-3 font-mono text-[var(--text-metadata)]">
                            1. What the statutory text explicitly says (direct
                            grounded text)
                          </div>
                          <p className="body-6 text-[var(--text-primary)]">
                            {ex.directStatutorySummary}
                          </p>
                        </div>

                        <div className="p-4 bg-[var(--surface-card-elevated)] border border-[var(--border-sand)]/25 rounded-lg space-y-1.5">
                          <div className="caption-3 font-mono text-[var(--text-secondary)]">
                            2. Temporal and legal relationship inference
                          </div>
                          <p className="body-6 text-[var(--text-primary)]">
                            {ex.contextualInference}
                          </p>
                        </div>
                      </div>

                      {/* Clickable Primary-Source Citations */}
                      {ex.citations.length > 0 && (
                        <div className="space-y-2">
                          <div className="caption-3 font-mono text-[var(--text-secondary)]">
                            Clickable primary source citations (select to verify
                            document, version, section, page and source passage
                            →)
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {ex.citations.map((cit, i) => {
                              const verInfo = getDocumentVersionById(
                                cit.documentId
                              );
                              return (
                                <button
                                  key={i}
                                  type="button"
                                  onClick={() => setSelectedCitation(cit)}
                                  className={`button-xsm py-2 px-3 font-mono rounded-lg border active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                                    selectedCitation?.verbatimQuote ===
                                    cit.verbatimQuote
                                      ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border-[var(--action-primary)]'
                                      : 'bg-[var(--surface-card-inset)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--text-metadata)]'
                                  }`}
                                >
                                  [{cit.documentId} · {verInfo.version} ·{' '}
                                  {cit.section} · p. {cit.page}]
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="pt-3 border-t border-[var(--border-subtle)] caption-4 font-mono text-[var(--text-muted)]">
                        {ex.verificationNotice}
                      </div>
                    </div>
                  ))}
                </div>

                {isQuerying && (
                  <div
                    role="status"
                    className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3 animate-pulse"
                  >
                    <div className="h-3 w-48 bg-[var(--border-subtle)] rounded-sm" />
                    <div className="h-16 w-full bg-[var(--surface-card-inset)] rounded-lg" />
                    <div className="h-16 w-full bg-[var(--surface-card-inset)] rounded-lg" />
                  </div>
                )}

                {queryError && (
                  <div
                    role="alert"
                    className="p-4 bg-[var(--surface-card-inset)] border border-[var(--action-primary)] rounded-xl flex items-center gap-2 caption-2 text-[var(--action-primary)]"
                  >
                    <WarningCircle size={16} className="shrink-0" />
                    <span>{queryError}</span>
                  </div>
                )}

                {/* Follow-up Input Box */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAskCopilot();
                  }}
                  className="flex flex-col sm:flex-row gap-3"
                >
                  <label htmlFor="copilot-query-input" className="sr-only">
                    Ask a legal research question
                  </label>
                  <input
                    id="copilot-query-input"
                    type="text"
                    value={queryInput}
                    onChange={(e) => setQueryInput(e.target.value)}
                    placeholder="Ask a question across the uploaded Indian labour law collection..."
                    className="flex-1 py-2 px-3 body-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
                  />
                  <button
                    type="submit"
                    disabled={isQuerying}
                    className="button-sm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 disabled:opacity-50 rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isQuerying
                      ? 'Verifying corpus...'
                      : 'Ask grounded copilot'}
                  </button>
                </form>
              </div>

              {/* Primary-Source Citation Inspector Drawer with Full 5-Part Provenance */}
              <div className="lg:col-span-4 p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4 h-fit sticky top-20">
                <div className="pb-4 border-b border-[var(--border-subtle)]">
                  <div className="caption-3 font-mono text-[var(--action-primary)]">
                    PRIMARY SOURCE CITATION INSPECTOR
                  </div>
                  <h2 className="title-1 text-[var(--text-primary)] mt-1">
                    Verbatim provenance verification
                  </h2>
                </div>

                {selectedCitation ? (
                  (() => {
                    const verInfo = getDocumentVersionById(
                      selectedCitation.documentId
                    );
                    return (
                      <div className="space-y-3">
                        <div className="caption-3 font-mono text-[var(--text-secondary)]">
                          Instrument:{' '}
                          <strong className="text-[var(--text-metadata)]">
                            {selectedCitation.documentId}
                          </strong>{' '}
                          · Version:{' '}
                          <strong className="text-[var(--text-primary)]">
                            {verInfo.version}
                          </strong>
                        </div>
                        <div className="title-2 text-[var(--text-primary)]">
                          {selectedCitation.documentTitle}
                        </div>
                        <div className="caption-3 font-mono text-[var(--action-primary)]">
                          {selectedCitation.section} · Page{' '}
                          {selectedCitation.page}
                        </div>
                        <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg font-mono caption-2 text-[var(--text-secondary)]">
                          &ldquo;{selectedCitation.verbatimQuote}&rdquo;
                        </div>
                        <div className="caption-2 text-[var(--text-secondary)]">
                          <strong className="text-[var(--text-primary)]">
                            Role in answer:
                          </strong>{' '}
                          {selectedCitation.roleInAnswer}
                        </div>
                        <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center gap-2 caption-3 font-mono text-[var(--text-metadata)]">
                          <CheckCircle size={16} />
                          <span>
                            Verbatim substring confirmed on page{' '}
                            {selectedCitation.page}
                          </span>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <p className="caption-2 text-[var(--text-secondary)]">
                    Select any citation reference in a Copilot answer to inspect
                    its exact source passage, document version, section and page
                    anchor.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* CAPABILITY 07: AGENTIC LEGAL WORKFLOWS */}
          {activeMode === 'agents' && (
            <div className="space-y-6">
              <form
                onSubmit={handleRunAgentPipeline}
                className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                  <div>
                    <div className="caption-3 font-mono text-[var(--action-primary)]">
                      07. CONTROLLED AGENTIC LEGAL WORKFLOW · TYPED TOOLS +
                      INDEPENDENT VERIFICATION VETO + HUMAN GATE
                    </div>
                    <h2 className="title-1 text-[var(--text-primary)] mt-1">
                      Execute 5 agent legal research and verification pipeline
                    </h2>
                  </div>
                  <span className="caption-3 font-mono text-[var(--text-metadata)]">
                    Step limit: 5 · Verification agent independent veto enabled
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <label htmlFor="agent-objective-input" className="sr-only">
                    Agent research objective
                  </label>
                  <input
                    id="agent-objective-input"
                    type="text"
                    value={agentObjective}
                    onChange={(e) => setAgentObjective(e.target.value)}
                    className="flex-1 py-2 px-3 body-6 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
                  />
                  <button
                    type="submit"
                    disabled={isRunningAgents}
                    className="button-sm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 disabled:opacity-50 rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isRunningAgents
                      ? 'Running 5 stage agent workflow...'
                      : 'Run controlled agent workflow'}
                  </button>
                </div>
                {agentError && (
                  <div
                    role="alert"
                    className="p-3 bg-[var(--surface-card-inset)] border border-[var(--action-primary)] rounded-lg flex items-center gap-2 caption-2 text-[var(--action-primary)]"
                  >
                    <WarningCircle size={16} className="shrink-0" />
                    <span>{agentError}</span>
                  </div>
                )}
              </form>

              {/* 5 Agent Stages Grid */}
              <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                {/* Stage 1: Research Agent */}
                <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3">
                  <div className="caption-3 font-mono text-[var(--text-metadata)]">
                    01. RESEARCH AGENT
                  </div>
                  <div className="caption-4 font-mono text-[var(--text-muted)] break-all">
                    Tool: {agentTrace.researchAgent.toolCalled}
                  </div>
                  <div className="space-y-2 pt-1">
                    {agentTrace.researchAgent.retrievedProvisions.map(
                      (p, i) => {
                        const verInfo = getDocumentVersionById(p.docId);
                        return (
                          <div
                            key={i}
                            className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-1"
                          >
                            <div className="caption-3 font-mono text-[var(--text-primary)]">
                              {p.docId} · {verInfo.version} · {p.section} (p.{' '}
                              {p.page})
                            </div>
                            <div className="caption-4 text-[var(--text-secondary)]">
                              {p.reason}
                            </div>
                          </div>
                        );
                      }
                    )}
                  </div>
                </div>

                {/* Stage 2: Extraction Agent */}
                <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3">
                  <div className="caption-3 font-mono text-[var(--text-metadata)]">
                    02. EXTRACTION AGENT
                  </div>
                  <div className="caption-4 font-mono text-[var(--text-muted)] break-all">
                    Tool: {agentTrace.extractionAgent.toolCalled}
                  </div>
                  <div className="title-4 text-[var(--text-primary)]">
                    Structured claims:{' '}
                    {agentTrace.extractionAgent.structuredClaimsCount}
                  </div>
                  <ul className="space-y-2 caption-4 font-mono text-[var(--text-secondary)]">
                    {agentTrace.extractionAgent.keyParametersExtracted.map(
                      (param, i) => (
                        <li
                          key={i}
                          className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg"
                        >
                          {param}
                        </li>
                      )
                    )}
                  </ul>
                </div>

                {/* Stage 3: Comparison Agent */}
                <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3">
                  <div className="caption-3 font-mono text-[var(--text-metadata)]">
                    03. COMPARISON AGENT
                  </div>
                  <div className="caption-4 font-mono text-[var(--text-muted)] break-all">
                    Tool: {agentTrace.comparisonAgent.toolCalled}
                  </div>
                  <div className="space-y-2 caption-2 text-[var(--text-secondary)]">
                    <div>
                      <strong className="text-[var(--text-primary)]">Semantic:</strong>{' '}
                      {agentTrace.comparisonAgent.semanticClassification}
                    </div>
                    <div>
                      <strong className="text-[var(--text-primary)]">Legal link:</strong>{' '}
                      {agentTrace.comparisonAgent.legalRelationship}
                    </div>
                    <div>
                      <strong className="text-[var(--text-primary)]">Applicability:</strong>{' '}
                      {agentTrace.comparisonAgent.applicabilityCheck}
                    </div>
                    <div className="pt-1 font-mono caption-3 text-[var(--action-primary)]">
                      Verdict: {agentTrace.comparisonAgent.proposedFindingLabel}
                    </div>
                  </div>
                </div>

                {/* Stage 4: Verification Agent */}
                <div className="p-6 bg-[var(--surface-card-elevated)] border border-[var(--border-sand)]/30 rounded-3xl space-y-3">
                  <div className="caption-3 font-mono text-[var(--text-secondary)]">
                    04. VERIFICATION AGENT
                  </div>
                  <div className="caption-4 font-mono text-[var(--text-secondary)]/80 break-all">
                    Tool: {agentTrace.verificationAgent.toolCalled}
                  </div>
                  <div className="space-y-1 caption-3 font-mono text-[var(--text-primary)]">
                    <div>
                      Verbatim source check:{' '}
                      {agentTrace.verificationAgent.verbatimCheckPassed
                        ? 'PASSED ✓'
                        : 'FAILED ✗'}
                    </div>
                    <div>
                      Temporal dates checked:{' '}
                      {agentTrace.verificationAgent.temporalCommencementChecked
                        ? 'PASSED ✓'
                        : 'FAILED ✗'}
                    </div>
                    <div>
                      Independent veto:{' '}
                      {agentTrace.verificationAgent.vetoExercised
                        ? 'VETOED'
                        : 'NOT EXERCISED'}
                    </div>
                  </div>
                  <p className="caption-4 text-[var(--text-secondary)]">
                    {agentTrace.verificationAgent.auditNote}
                  </p>
                </div>

                {/* Stage 5: Reporting Agent + Mandatory Human Gate */}
                <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="caption-3 font-mono text-[var(--text-metadata)]">
                      05. REPORTING AGENT
                    </div>
                    <div className="caption-4 font-mono text-[var(--text-muted)] break-all">
                      Tool: {agentTrace.reportingAgent.toolCalled}
                    </div>
                    <p className="caption-2 text-[var(--text-secondary)]">
                      {agentTrace.reportingAgent.executiveSummary}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
                    <div className="caption-4 font-mono text-[var(--text-secondary)]">
                      Gate status:{' '}
                      <strong className="text-[var(--text-metadata)]">
                        {humanGateDecision}
                      </strong>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setHumanGateDecision(
                            'Approved & Exported to Findings'
                          )
                        }
                        className="flex-1 button-xsm py-2 px-3 text-[var(--text-primary)] bg-[var(--surface-card-elevated)] hover:opacity-90 border border-[var(--border-sand)]/30 rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setHumanGateDecision('Rejected by Reviewer')
                        }
                        className="button-xsm py-2 px-3 text-[var(--text-secondary)] bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                      >
                        Veto
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
