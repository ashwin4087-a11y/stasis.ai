import React, { useEffect, useRef, useState } from 'react';
import {
  LegalDocument,
  ResearchCollection,
  ResearchDomain,
} from '../types/stasis';
import { getDocumentVersionById } from './shared/WorkspaceStates';
import { BrandMark } from './shared/BrandLogo';
import {
  ArrowUp,
  ArrowUpRight,
  BookOpenText,
  Check,
  CheckCircle,
  Copy,
  FileText,
  List,
  Plus,
  Scales,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import {
  CopilotCitation,
  stasisApi,
} from '../lib/api';
import {
  formatCitationLocation,
  formatVerificationNotice,
  isEmptyScopedCollection,
  pruneDeletedDocumentFromChunkCache,
  resolveCitationPassageMatch,
  resolveInspectorSources,
  resolveSelectedCitationForResponse,
} from '../lib/copilotCitationState';

interface CopilotAndAgentsViewProps {
  documents: LegalDocument[];
  collections: ResearchCollection[];
  activeCollectionId: string | null;
  onSelectCollection: (collectionId: string | null) => void;
  onOpenMobileSidebar?: () => void;
}

interface CopilotExchange {
  id: string;
  question: string;
  domain: ResearchDomain;
  assumedDateUsed: string;
  abstentionTriggered: boolean;
  directStatutorySummary: string;
  contextualInference: string;
  citations: CopilotCitation[];
  verificationNotice: string;
  isSample?: boolean;
}

interface CachedChunk {
  id: string;
  page_number: number;
  section_reference: string | null;
  content: string;
}

type ChunkCacheEntry =
  | { status: 'loading'; chunks: CachedChunk[] }
  | { status: 'loaded'; chunks: CachedChunk[] }
  | { status: 'unavailable'; chunks: CachedChunk[]; error: string };

function getLocalIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const CopilotAndAgentsView: React.FC<CopilotAndAgentsViewProps> = ({
  documents,
  collections,
  activeCollectionId,
  onSelectCollection,
  onOpenMobileSidebar,
}) => {
  const uploadedDocuments = documents.filter(
    (doc) => doc.type === 'Uploaded PDF'
  );
  const initialCollection =
    collections.find((col) => col.id === activeCollectionId) || null;

  const [activeMode, setActiveMode] = useState<'copilot' | 'agents'>('copilot');
  const [selectedDomain, setSelectedDomain] = useState<ResearchDomain>(
    initialCollection?.domain ?? 'legal'
  );
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>(
    initialCollection ? initialCollection.documentIds : []
  );
  const [assumedDate, setAssumedDate] = useState<string>(getLocalIsoDate);
  const [queryInput, setQueryInput] = useState<string>('');
  const [isQuerying, setIsQuerying] = useState<boolean>(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [copiedCitationKey, setCopiedCitationKey] = useState<string | null>(null);
  const [chunkCache, setChunkCache] = useState<Record<string, ChunkCacheEntry>>({});
  const [chunkRetryNonce, setChunkRetryNonce] = useState<number>(0);
  const requestedChunkDocsRef = useRef<Set<string>>(new Set());
  const previousDocIdsRef = useRef<Set<string>>(
    new Set(documents.map((doc) => doc.id))
  );
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const highlightedMarkRef = useRef<HTMLElement | null>(null);
  const [selectedCitation, setSelectedCitation] =
    useState<CopilotCitation | null>(null);
  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(false);

  const [exchanges, setExchanges] = useState<CopilotExchange[]>([]);

  const [agentObjective, setAgentObjective] = useState<string>(
    'Audit standing orders worker headcount thresholds across Central Industrial Relations Code, 2020 and Tamil Nadu State Rules, verifying whether any sectoral exemptions apply.'
  );
  const [isRunningAgents, setIsRunningAgents] = useState<boolean>(false);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [humanGateDecision, setHumanGateDecision] = useState<
    | 'Pending review'
    | 'Marked reviewed'
    | 'Rejected draft'
  >('Pending review');
  const [agentTrace, setAgentTrace] = useState<{
    executionMode: 'single_model_call' | 'illustrative_sample';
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
    executionMode: 'illustrative_sample',
    researchAgent: {
      toolCalled: 'Illustrative sample; no retrieval tool was executed.',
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
      toolCalled: 'Illustrative sample; no extraction tool was executed.',
      structuredClaimsCount: 2,
      keyParametersExtracted: [
        'DOC-006 v1.0 Sec 28(1) p.21: threshold=300 workers, window=6 months, modality=mandatory, jurisdiction=Central',
        'DOC-007 v1.0 Rule 4(1) p.5: threshold=100 workers, window=90 days, modality=mandatory, jurisdiction=Tamil Nadu, exception=IT/ITeS G.O. Ms. 78 until 2027-05-31',
      ],
    },
    comparisonAgent: {
      toolCalled: 'Illustrative sample; no comparison tool was executed.',
      semanticClassification:
        'Contradiction (300 workers / 6 months vs 100 workers / 90 days)',
      legalRelationship:
        'State jurisdictional carve out and sectoral proviso exception',
      applicabilityCheck:
        'Both in force concurrently after 2025-06-01; applies to Tamil Nadu establishments with 100 to 299 workers.',
      proposedFindingLabel: 'Possible contradiction; legal context required',
    },
    verificationAgent: {
      toolCalled: 'Illustrative sample; no verification tool was executed.',
      verbatimCheckPassed: false,
      temporalCommencementChecked: false,
      vetoExercised: false,
      auditNote:
        'Illustrative sample only. No independent quotation or date verification was performed.',
    },
    reportingAgent: {
      toolCalled: 'Illustrative sample; no reporting tool was executed.',
      executiveSummary:
        'Establishments in Tamil Nadu employing between 100 and 299 workers are outside the Central 300 worker floor in Section 28(1) of DOC-006, but are covered under Tamil Nadu Rule 4(1) (DOC-007) within a 90 day window unless covered by the IT/ITeS G.O. Ms. 78 exemption.',
      recommendedHumanAction:
        'Approve finding for compliance matrix with a jurisdictional applicability alert for Tamil Nadu facilities.',
    },
  });

  useEffect(() => {
    if (!activeCollectionId) return;
    const matched = collections.find((col) => col.id === activeCollectionId);
    if (!matched) return;
    setSelectedDomain(matched.domain);
    setSelectedDocumentIds(matched.documentIds);
  }, [activeCollectionId, collections]);

  useEffect(() => {
    const validIds = new Set(documents.map((doc) => doc.id));
    const removedIds = Array.from(previousDocIdsRef.current).filter(
      (id) => !validIds.has(id)
    );
    previousDocIdsRef.current = validIds;

    setSelectedDocumentIds((prev) => {
      const filtered = prev.filter((id) => validIds.has(id));
      return filtered.length === prev.length ? prev : filtered;
    });
    const staleCachedIds = Object.keys(chunkCache).filter(
      (docId) => !validIds.has(docId)
    );
    if (staleCachedIds.length > 0) {
      let nextCache = chunkCache;
      for (const staleId of staleCachedIds) {
        requestedChunkDocsRef.current.delete(staleId);
        nextCache = pruneDeletedDocumentFromChunkCache(nextCache, staleId);
      }
      setChunkCache(nextCache);
    }
    if (
      selectedCitation &&
      removedIds.includes(selectedCitation.documentId)
    ) {
      setSelectedCitation(null);
      setIsInspectorOpen(false);
    }
  }, [documents, chunkCache, selectedCitation]);

  useEffect(() => {
    if (!selectedCitation) return;
    const docId = selectedCitation.documentId;
    const matchedDoc = documents.find((doc) => doc.id === docId);
    if (matchedDoc && matchedDoc.provisions.length > 0) {
      return;
    }
    if (requestedChunkDocsRef.current.has(docId)) {
      return;
    }

    requestedChunkDocsRef.current.add(docId);
    setChunkCache((prev) => ({
      ...prev,
      [docId]: { status: 'loading', chunks: [] },
    }));

    let active = true;
    let settled = false;
    void (async () => {
      try {
        const { items } = await stasisApi.getDocumentChunks(docId);
        settled = true;
        if (!active) return;
        setChunkCache((prev) => ({
          ...prev,
          [docId]: { status: 'loaded', chunks: items },
        }));
      } catch (err) {
        settled = true;
        if (!active) return;
        setChunkCache((prev) => ({
          ...prev,
          [docId]: {
            status: 'unavailable',
            chunks: [],
            error:
              err instanceof Error
                ? err.message
                : 'Source chunks are unavailable for this document.',
          },
        }));
      }
    })();

    return () => {
      active = false;
      if (!settled) {
        requestedChunkDocsRef.current.delete(docId);
      }
    };
  }, [selectedCitation, documents, chunkRetryNonce]);

  const handleRetryChunkFetch = (docId: string) => {
    requestedChunkDocsRef.current.delete(docId);
    setChunkCache((prev) => pruneDeletedDocumentFromChunkCache(prev, docId));
    setChunkRetryNonce((n) => n + 1);
  };

  const handleSelectScopeCollection = (collectionId: string) => {
    if (!collectionId) {
      onSelectCollection(null);
      setSelectedDocumentIds([]);
      return;
    }
    const matched = collections.find((col) => col.id === collectionId);
    onSelectCollection(collectionId);
    if (matched) {
      setSelectedDomain(matched.domain);
      setSelectedDocumentIds(matched.documentIds);
    }
  };

  const handleToggleScopeDocument = (docId: string) => {
    if (activeCollectionId) {
      onSelectCollection(null);
    }
    setSelectedDocumentIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleAskCopilot = async (questionText?: string) => {
    const q = (questionText ?? queryInput).trim();
    if (!q) {
      setQueryError(
        'Enter a research question before submitting to the Grounded Copilot.'
      );
      return;
    }
    if (isEmptyScopedCollection(activeCollectionId, selectedDocumentIds)) {
      setQueryError(
        `Collection "${activeCollection?.name || 'Active collection'}" has no indexed PDFs. Select at least one document or switch scope to "All documents".`
      );
      return;
    }
    setIsQuerying(true);
    setQueryError(null);

    const liveHistory = exchanges
      .filter((exchange) => !exchange.isSample && exchange.domain === selectedDomain)
      .slice(-2)
      .map((exchange) => ({
        question: exchange.question,
        directStatutorySummary: exchange.directStatutorySummary,
      }));
    const scopedDocumentIds =
      activeCollectionId !== null || selectedDocumentIds.length > 0
        ? selectedDocumentIds
        : undefined;

    try {
      const data = await stasisApi.askCopilot(
        q,
        assumedDate,
        liveHistory,
        {
          domain: selectedDomain,
          documentIds: scopedDocumentIds,
        }
      );

      const newExchange: CopilotExchange = {
        id: `EX-0${exchanges.length + 1}`,
        question: q,
        domain: selectedDomain,
        assumedDateUsed: data.assumedDateUsed,
        abstentionTriggered: data.abstentionTriggered,
        directStatutorySummary: data.directStatutorySummary,
        contextualInference: data.contextualInference,
        citations: data.citations,
        verificationNotice: data.verificationNotice,
      };

      setExchanges((prev) => [...prev, newExchange]);
      const nextCitation = resolveSelectedCitationForResponse(
        newExchange.citations
      );
      setSelectedCitation(nextCitation);
      setIsInspectorOpen(nextCitation !== null);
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
    if (isEmptyScopedCollection(activeCollectionId, selectedDocumentIds)) {
      setAgentError(
        `Collection "${activeCollection?.name || 'Active collection'}" has no indexed PDFs. Select at least one document or switch scope to "All documents".`
      );
      return;
    }
    setIsRunningAgents(true);
    setAgentError(null);
    setHumanGateDecision('Pending review');

    const scopedDocumentIds =
      activeCollectionId !== null || selectedDocumentIds.length > 0
        ? selectedDocumentIds
        : undefined;

    try {
      const data = await stasisApi.runWorkflow(agentObjective, assumedDate, {
        domain: selectedDomain,
        documentIds: scopedDocumentIds,
      });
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

  useEffect(() => {
    if (exchanges.length > 0 || isQuerying) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [exchanges.length, isQuerying]);

  useEffect(() => {
    if (!isInspectorOpen || !selectedCitation) return;
    const rafId = window.requestAnimationFrame(() => {
      highlightedMarkRef.current?.scrollIntoView({
        block: 'center',
        behavior: 'smooth',
      });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [isInspectorOpen, selectedCitation, chunkCache]);

  const activeCollection =
    collections.find((col) => col.id === activeCollectionId) || null;
  const inspectorSources = resolveInspectorSources(exchanges, selectedCitation);

  const suggestedPrompts =
    selectedDomain === 'academic'
      ? [
          {
            title: 'No Recurrence',
            subtitle: 'Why recurrence was replaced in the Transformer model',
            prompt:
              'Why did the authors avoid recurrence in the Transformer architecture?',
          },
          {
            title: 'Scaled Attention',
            subtitle: 'Dot-product attention and scaling formulation',
            prompt: 'How does scaled dot-product attention work?',
          },
          {
            title: 'BLEU Results',
            subtitle: 'Reported WMT 2014 English-to-German BLEU score',
            prompt:
              'What BLEU score did the big Transformer model achieve on WMT 2014 English-to-German?',
          },
        ]
      : [
          {
            title: 'Key Deadlines',
            subtitle: 'Statutory duties and filing windows across the corpus',
            prompt:
              'What obligations and filing deadlines apply across the scoped legal documents?',
          },
          {
            title: 'Effective Rules',
            subtitle: 'Which rules govern on the chosen effective date',
            prompt:
              'Which provisions govern on the selected effective date, and are there conflicting rules?',
          },
          {
            title: 'Fines & Exemptions',
            subtitle: 'Explicit statutory consequences and carved-out scope',
            prompt:
              'What statutory penalties or exemptions are explicitly stated in the corpus?',
          },
        ];

  const handleCopyExcerpt = async (
    citation: CopilotCitation,
    passage?: string
  ) => {
    const key = `${citation.documentId}:${citation.page}:${citation.verbatimQuote}`;
    const locationLabel = formatCitationLocation(
      citation.section,
      citation.page,
      'full'
    );
    const copyPayload = `${citation.documentTitle} (${locationLabel})\n\n"${citation.verbatimQuote}"${
      passage && passage !== citation.verbatimQuote ? `\n\nContext:\n${passage}` : ''
    }`;
    try {
      await navigator.clipboard.writeText(copyPayload);
      setCopiedCitationKey(key);
      window.setTimeout(() => setCopiedCitationKey(null), 1800);
    } catch {
      // Ignore clipboard permission restrictions.
    }
  };

  const emptyCollectionWarning = isEmptyScopedCollection(
    activeCollectionId,
    selectedDocumentIds
  );

  const renderScopeBar = () => (
    <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--surface-nav)]/75 px-3 sm:px-4 py-2 space-y-1.5">
      <div className="flex items-center justify-between gap-2 caption-4 font-mono whitespace-nowrap overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <select
            value={selectedDomain}
            onChange={(e) =>
              setSelectedDomain(e.target.value as ResearchDomain)
            }
            aria-label="Research domain"
            className="py-1 px-2 bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-md text-[var(--text-primary)] shrink-0"
          >
            <option value="legal">Legal</option>
            <option value="academic">Academic</option>
          </select>

          <select
            value={activeCollectionId || ''}
            onChange={(e) => handleSelectScopeCollection(e.target.value)}
            aria-label="Research collection scope"
            className="py-1 px-2 bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-md text-[var(--text-primary)] max-w-[145px] truncate shrink-0"
          >
            <option value="">All documents</option>
            {collections.map((col) => (
              <option key={col.id} value={col.id}>
                {col.name} ({col.domain} · {col.documentIds.length})
              </option>
            ))}
          </select>

          <input
            type="date"
            value={assumedDate}
            onChange={(e) => setAssumedDate(e.target.value)}
            aria-label="Assumed temporal date for research copilot"
            className="py-1 px-1.5 bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-md text-[var(--text-primary)] shrink-0"
          />

          {uploadedDocuments.length > 0 && (
            <div className="flex items-center gap-1.5 pl-1 shrink-0">
              {uploadedDocuments.map((doc) => {
                const checked = selectedDocumentIds.includes(doc.id);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => handleToggleScopeDocument(doc.id)}
                    aria-pressed={checked}
                    title={`${doc.title} (${doc.id})`}
                    className={`caption-4 font-mono py-0.5 px-2 rounded-md border transition-colors whitespace-nowrap shrink-0 max-w-[205px] truncate cursor-pointer ${
                      checked
                        ? 'bg-[var(--surface-forest)] text-[var(--text-primary)] border-[var(--border-sand)]/50'
                        : 'bg-[var(--surface-card)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--text-metadata)]'
                    }`}
                  >
                    {checked ? '✓ ' : '+ '}
                    {doc.title} ({doc.id.slice(0, 6)})
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <span className="text-[var(--text-metadata)] whitespace-nowrap shrink-0 pl-2">
          {uploadedDocuments.length === 0
            ? '0 indexed PDFs'
            : selectedDocumentIds.length === 0 && !activeCollectionId
              ? 'All PDFs'
              : `${selectedDocumentIds.length} scoped`}
        </span>
      </div>
      {emptyCollectionWarning && (
        <div
          role="status"
          className="caption-4 font-mono text-[var(--action-primary)] flex items-center gap-1.5"
        >
          <WarningCircle size={13} className="shrink-0" />
          <span>
            Collection &ldquo;{activeCollection?.name}&rdquo; has 0 indexed documents — add PDFs in Document intelligence or switch to &ldquo;All documents&rdquo;.
          </span>
        </div>
      )}
    </div>
  );

  const renderComposer = (variant: 'welcome' | 'conversation') => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        handleAskCopilot();
      }}
      className="rounded-2xl border border-[var(--border-card)] bg-[var(--surface-card)] shadow-sm focus-within:border-[var(--border-sand)]/60 transition-colors"
    >
      <div className={variant === 'welcome' ? 'px-4 pt-3.5 pb-1.5' : 'px-4 pt-3 pb-1'}>
        <label htmlFor="copilot-query-input" className="sr-only">
          Ask a research question
        </label>
        <textarea
          id="copilot-query-input"
          rows={variant === 'welcome' ? 3 : 2}
          value={queryInput}
          onChange={(e) => setQueryInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (!isQuerying && queryInput.trim()) {
                handleAskCopilot();
              }
            }
          }}
          placeholder={
            selectedDomain === 'academic'
              ? 'Ask a research question across your selected papers...'
              : 'Ask a research question across your selected documents...'
          }
          className="w-full resize-none bg-transparent body-6 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />
      </div>

      <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-1">
        <span className="hidden sm:inline caption-4 font-mono text-[var(--text-muted)]">
          Enter to send · Shift+Enter for new line
        </span>
        <button
          type="submit"
          disabled={isQuerying}
          className="ml-auto inline-flex items-center gap-1.5 button-xsm py-2 px-3.5 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 disabled:opacity-50 rounded-xl active:scale-[0.98] transition-[transform,opacity] duration-200 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>{isQuerying ? 'Verifying corpus...' : 'Ask grounded copilot'}</span>
          <ArrowUp size={14} weight="bold" />
        </button>
      </div>
    </form>
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[var(--surface-page)]">
      {/* Single Consolidated Top Header */}
      <header className="h-14 shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 border-b border-[var(--border-forest)] bg-[var(--surface-nav)]/95">
        <div className="flex items-center gap-3 min-w-0">
          {onOpenMobileSidebar && (
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              className="lg:hidden p-2 text-[var(--text-primary)] bg-[var(--surface-forest)] border border-[var(--border-forest)] rounded-lg cursor-pointer"
              aria-label="Open navigation menu"
            >
              <List size={16} />
            </button>
          )}
          <h1 className="title-3 text-[var(--text-primary)] truncate">
            Research Copilot
          </h1>
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[var(--surface-card)] border border-[var(--border-card)] caption-4 font-mono text-[var(--text-metadata)]">
            <span>{selectedDomain === 'academic' ? 'Academic' : 'Legal'}</span>
            {activeCollection && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[var(--text-secondary)]">
                  {activeCollection.name}
                </span>
              </>
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {activeMode === 'copilot' && exchanges.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setExchanges([]);
                setSelectedCitation(null);
                setIsInspectorOpen(false);
                setQueryError(null);
              }}
              aria-label="New chat"
              className="button-xsm py-1.5 px-2 sm:px-2.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus size={14} weight="bold" />
              <span className="hidden sm:inline">New chat</span>
            </button>
          )}

          {activeMode === 'copilot' && inspectorSources.length > 0 && (
            <button
              type="button"
              onClick={() => setIsInspectorOpen((prev) => !prev)}
              aria-expanded={isInspectorOpen}
              className={`button-xsm py-1.5 px-2 sm:px-2.5 rounded-lg border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                isInspectorOpen
                  ? 'bg-[var(--surface-forest)] text-[var(--text-primary)] border-[var(--border-sand)]/50'
                  : 'bg-[var(--surface-card)] text-[var(--text-secondary)] border-[var(--border-card)] hover:text-[var(--text-primary)]'
              }`}
            >
              <BookOpenText size={14} />
              <span>
                <span className="hidden sm:inline">Sources </span>({inspectorSources.length})
              </span>
            </button>
          )}

          <div className="flex items-center gap-1 p-1 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl">
            <button
              type="button"
              onClick={() => setActiveMode('copilot')}
              className={`button-xsm py-1 px-2 sm:px-2.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeMode === 'copilot'
                  ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border border-[var(--border-sand)]/30'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-card-inset)]'
              }`}
            >
              <span className="hidden sm:inline">Grounded Copilot</span>
              <span className="sm:hidden">Copilot</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveMode('agents')}
              className={`button-xsm py-1 px-2.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeMode === 'agents'
                  ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border border-[var(--border-sand)]/30'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-card-inset)]'
              }`}
            >
              Staged Analysis
            </button>
          </div>
        </div>
      </header>

      {/* Primary Fixed-Viewport Research Workspace */}
      {activeMode === 'copilot' && (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Conversation Column (independently scrolling center + anchored bottom composer) */}
          <div className="flex-1 min-w-0 flex flex-col min-h-0 overflow-hidden">
            {renderScopeBar()}

            {exchanges.length === 0 && !isQuerying ? (
              <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-8 flex flex-col justify-center">
                <div className="mx-auto w-full max-w-[740px] space-y-6">
                  <div className="text-center space-y-3">
                    <div className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-card)] bg-[var(--surface-card)] px-3 py-1.5">
                      <BrandMark size={18} />
                      <span className="caption-3 font-medium text-[var(--text-primary)]">
                        STASIS.ai
                      </span>
                      <span
                        aria-hidden="true"
                        className="text-[var(--border-subtle)]"
                      >
                        |
                      </span>
                      <span className="caption-4 font-mono text-[var(--text-secondary)]">
                        {selectedDomain === 'academic'
                          ? 'Academic Research'
                          : 'Legal Document Research'}
                      </span>
                    </div>

                    <h2 className="heading-4 text-[var(--text-primary)]">
                      What are we looking into today?
                    </h2>
                    <p className="body-6 text-[var(--text-secondary)] max-w-md mx-auto">
                      Ask grounded questions across your uploaded documents and verify every citation against extracted page text.
                    </p>
                  </div>

                  {renderComposer('welcome')}

                  {queryError && (
                    <div
                      role="alert"
                      className="p-3.5 bg-[var(--surface-card)] border border-[var(--action-primary)] rounded-xl flex items-center gap-2 caption-2 text-[var(--action-primary)]"
                    >
                      <WarningCircle size={16} className="shrink-0" />
                      <span>{queryError}</span>
                    </div>
                  )}

                  {/* Non-Truncating Suggested Inquiries Row */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-0.5 caption-4 font-mono text-[var(--text-metadata)]">
                      <span>Suggested inquiries</span>
                      <span>
                        {selectedDomain === 'academic'
                          ? 'Sections · Methodology · Results'
                          : 'Obligations · Effective Dates · Exemptions'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {suggestedPrompts.map((item, idx) => {
                        const Icon =
                          idx === 0
                            ? BookOpenText
                            : idx === 1
                              ? Scales
                              : FileText;
                        return (
                          <button
                            key={item.title}
                            type="button"
                            onClick={() => handleAskCopilot(item.prompt)}
                            disabled={isQuerying}
                            className="group flex flex-col justify-between rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] p-3.5 text-left hover:border-[var(--border-sand)]/50 hover:bg-[var(--surface-card-elevated)]/60 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--surface-card-inset)] text-[var(--border-sand)]">
                                  <Icon size={14} />
                                </span>
                                <span className="title-4 text-[var(--text-primary)] whitespace-nowrap">
                                  {item.title}
                                </span>
                              </div>
                              <ArrowUpRight
                                size={14}
                                className="shrink-0 text-[var(--text-muted)] group-hover:text-[var(--text-primary)]"
                              />
                            </div>
                            <p className="caption-5 text-[var(--text-secondary)] line-clamp-2">
                              {item.subtitle}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Independently Scrolling Conversation Feed */}
                <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-6">
                  <div className="mx-auto max-w-3xl divide-y divide-[var(--border-subtle)]/60">
                    {exchanges.map((ex) => (
                      <div key={ex.id} className="py-6 first:pt-0 space-y-5">
                        {/* User Prompt Bubble */}
                        <div className="flex flex-col items-end">
                          <div className="max-w-2xl rounded-2xl rounded-tr-sm border border-[var(--border-card)] bg-[var(--surface-card)] px-4 py-2.5 body-6 text-[var(--text-primary)]">
                            {ex.question}
                          </div>
                        </div>

                        {/* Editorial Assistant Reply */}
                        <article className="flex items-start gap-3.5">
                          <div className="mt-0.5 shrink-0 rounded-lg border border-[var(--border-card)] bg-[var(--surface-card)] p-1.5">
                            <BrandMark size={20} />
                          </div>

                          <div className="min-w-0 flex-1 space-y-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 caption-4 font-mono text-[var(--text-metadata)]">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[var(--text-primary)] font-semibold">
                                  STASIS.ai
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{ex.domain.toUpperCase()}</span>
                                <span aria-hidden="true">·</span>
                                <span>{ex.assumedDateUsed}</span>
                                {ex.citations.length > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>
                                      {ex.citations.length} traceable{' '}
                                      {ex.citations.length === 1
                                        ? 'citation'
                                        : 'citations'}
                                    </span>
                                  </>
                                )}
                              </div>
                              {ex.abstentionTriggered && (
                                <span className="text-[var(--action-primary)]">
                                  Insufficient evidence (Abstained)
                                </span>
                              )}
                            </div>

                            {/* Clean Editorial Typography (no nested bordered boxes) */}
                            <div className="space-y-3">
                              <div className="space-y-1">
                                <div className="caption-4 font-mono text-[var(--text-metadata)] tracking-wide">
                                  {ex.domain === 'academic'
                                    ? 'DIRECT PAPER EVIDENCE'
                                    : 'DIRECT STATUTORY TEXT'}
                                </div>
                                <p className="body-6 leading-relaxed text-[var(--text-primary)]">
                                  {ex.directStatutorySummary}
                                </p>
                              </div>

                              <div className="border-l-2 border-[var(--border-sand)]/40 pl-3.5 space-y-1">
                                <div className="caption-4 font-mono text-[var(--text-secondary)] tracking-wide">
                                  {ex.domain === 'academic'
                                    ? 'ANALYTICAL SYNTHESIS'
                                    : 'RELATIONSHIP SYNTHESIS'}
                                </div>
                                <p className="body-6 leading-relaxed text-[var(--text-secondary)]">
                                  {ex.contextualInference}
                                </p>
                              </div>
                            </div>

                            {/* Compact Traceable Citation Pills */}
                            {ex.citations.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {ex.citations.map((cit, i) => {
                                  const verInfo = getDocumentVersionById(
                                    cit.documentId
                                  );
                                  const isSelectedCit =
                                    selectedCitation?.documentId === cit.documentId &&
                                    selectedCitation?.page === cit.page &&
                                    selectedCitation?.verbatimQuote ===
                                      cit.verbatimQuote;
                                  const sourceLabel = verInfo.verified
                                    ? verInfo.version
                                    : cit.documentTitle;
                                  const locLabel = formatCitationLocation(
                                    cit.section,
                                    cit.page,
                                    'short'
                                  );
                                  return (
                                    <button
                                      key={i}
                                      type="button"
                                      onClick={() => {
                                        setSelectedCitation(cit);
                                        setIsInspectorOpen(true);
                                      }}
                                      className={`button-xsm py-1.5 px-2.5 font-mono rounded-lg border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                        isSelectedCit
                                          ? 'bg-[var(--action-primary)] text-[var(--text-primary)] border-[var(--action-primary)]'
                                          : 'bg-[var(--surface-card)] text-[var(--text-secondary)] border-[var(--border-card)] hover:border-[var(--border-sand)]/50 hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      <BookOpenText size={13} />
                                      <span>
                                        [{i + 1}] {sourceLabel} · {locLabel}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            <div className="caption-5 font-mono text-[var(--text-muted)]">
                              {formatVerificationNotice(
                                ex.verificationNotice,
                                ex.citations.length,
                                ex.abstentionTriggered
                              )}
                            </div>
                          </div>
                        </article>
                      </div>
                    ))}

                    {isQuerying && (
                      <div
                        role="status"
                        className="py-5 flex items-start gap-3.5"
                      >
                        <div className="shrink-0 rounded-lg border border-[var(--border-card)] bg-[var(--surface-card)] p-1.5 animate-pulse">
                          <BrandMark size={20} />
                        </div>
                        <div className="space-y-1 pt-0.5">
                          <div className="caption-3 font-mono text-[var(--text-primary)]">
                            Examining source text & verifying citations...
                          </div>
                          <div className="caption-4 text-[var(--text-secondary)]">
                            Retrieving hybrid chunks and confirming verbatim page provenance
                          </div>
                        </div>
                      </div>
                    )}

                    {queryError && (
                      <div
                        role="alert"
                        className="my-3 p-3.5 bg-[var(--surface-card)] border border-[var(--action-primary)] rounded-xl flex items-center gap-2 caption-2 text-[var(--action-primary)]"
                      >
                        <WarningCircle size={16} className="shrink-0" />
                        <span>{queryError}</span>
                      </div>
                    )}

                    <div ref={messagesEndRef} />
                  </div>
                </div>

                {/* Anchored Bottom Composer */}
                <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--surface-nav)]/90 px-4 sm:px-6 py-3">
                  <div className="mx-auto max-w-3xl">
                    {renderComposer('conversation')}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Full-Height Docked Citation Inspector (pinned switcher + scrollable source passage) */}
          {isInspectorOpen && inspectorSources.length > 0 && (
            <>
              <div
                onClick={() => setIsInspectorOpen(false)}
                aria-hidden="true"
                className="fixed inset-0 z-40 bg-black/60 lg:hidden"
              />
              <aside
                aria-label="Citation inspector"
                className="fixed inset-y-0 right-0 z-50 w-full max-w-md lg:static lg:z-10 lg:w-[410px] xl:w-[440px] h-full flex flex-col border-l border-[var(--border-forest)] bg-[var(--surface-nav)] shrink-0 overflow-hidden"
              >
              <div className="shrink-0 px-5 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                <div>
                  <div className="caption-4 font-mono text-[var(--action-primary)]">
                    CITATION INSPECTOR
                  </div>
                  <h2 className="title-3 text-[var(--text-primary)]">
                    Sources Used ({inspectorSources.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsInspectorOpen(false)}
                  aria-label="Close citation inspector"
                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-card)] cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Pinned Source Switcher List */}
              <div className="shrink-0 max-h-36 overflow-y-auto px-5 py-3 border-b border-[var(--border-subtle)] space-y-1.5 bg-[var(--surface-nav)]">
                {inspectorSources.map((src, idx) => {
                  const isActiveSrc =
                    selectedCitation?.documentId === src.documentId &&
                    selectedCitation?.page === src.page &&
                    selectedCitation?.verbatimQuote === src.verbatimQuote;
                  const locLabel = formatCitationLocation(
                    src.section,
                    src.page,
                    'short'
                  );
                  return (
                    <button
                      key={`${src.documentId}-${src.page}-${idx}`}
                      type="button"
                      onClick={() => setSelectedCitation(src)}
                      className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-left caption-4 transition-colors cursor-pointer ${
                        isActiveSrc
                          ? 'border-[var(--border-sand)]/60 bg-[var(--surface-card-elevated)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="truncate font-mono">
                        <strong className="text-[var(--action-primary)]">
                          [{idx + 1}]
                        </strong>{' '}
                        {src.documentTitle} · {locLabel}
                      </span>
                      <span className="shrink-0 font-mono text-[var(--text-metadata)]">
                        {isActiveSrc ? 'Active' : 'Inspect'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedCitation &&
                (() => {
                  const verInfo = getDocumentVersionById(
                    selectedCitation.documentId
                  );
                  const matchedDoc = documents.find(
                    (doc) => doc.id === selectedCitation.documentId
                  );
                  const displayVersion = verInfo.verified
                    ? verInfo.version
                    : matchedDoc?.version || verInfo.version;

                  const cacheEntry = chunkCache[selectedCitation.documentId];
                  const availableChunks: CachedChunk[] =
                    matchedDoc && matchedDoc.provisions.length > 0
                      ? matchedDoc.provisions.map((prov) => ({
                          id: prov.id,
                          page_number: prov.page,
                          section_reference: prov.section,
                          content: prov.text,
                        }))
                      : cacheEntry?.status === 'loaded'
                        ? cacheEntry.chunks
                        : [];

                  const { chunk: matchedChunk, range: matchRange } =
                    resolveCitationPassageMatch(
                      availableChunks,
                      selectedCitation.verbatimQuote,
                      selectedCitation.page
                    );

                  const isLoadingChunks =
                    !(matchedDoc && matchedDoc.provisions.length > 0) &&
                    cacheEntry?.status === 'loading';
                  const unavailableError =
                    !(matchedDoc && matchedDoc.provisions.length > 0) &&
                    cacheEntry?.status === 'unavailable'
                      ? cacheEntry.error
                      : null;
                  const currentCopyKey = `${selectedCitation.documentId}:${selectedCitation.page}:${selectedCitation.verbatimQuote}`;
                  const fullLocLabel = formatCitationLocation(
                    selectedCitation.section,
                    selectedCitation.page,
                    'full'
                  );

                  return (
                    <div className="flex-1 min-h-0 flex flex-col px-5 py-3.5 gap-3 overflow-hidden">
                      {/* Pinned Provenance Summary & Copy Excerpt */}
                      <div className="shrink-0 p-3.5 rounded-2xl bg-[var(--surface-card)] border border-[var(--border-card)] space-y-1.5">
                        <div className="flex items-center justify-between gap-2 caption-4 font-mono text-[var(--text-secondary)]">
                          <span>
                            {selectedCitation.documentId.slice(0, 8)} ·{' '}
                            <strong className="text-[var(--text-primary)]">
                              {displayVersion}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyExcerpt(
                                selectedCitation,
                                matchedChunk?.content
                              )
                            }
                            className="inline-flex items-center gap-1 text-[var(--border-sand)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            {copiedCitationKey === currentCopyKey ? (
                              <>
                                <Check size={12} />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy size={12} />
                                <span>Copy excerpt</span>
                              </>
                            )}
                          </button>
                        </div>
                        <div className="title-4 text-[var(--text-primary)]">
                          {selectedCitation.documentTitle}
                        </div>
                        <div className="caption-4 font-mono text-[var(--action-primary)]">
                          {fullLocLabel}
                        </div>
                        <div className="caption-4 text-[var(--text-secondary)]">
                          <strong className="text-[var(--text-primary)]">
                            Role:
                          </strong>{' '}
                          {selectedCitation.roleInAnswer}
                        </div>
                      </div>

                      {/* Independently Scrolling Source Passage */}
                      <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
                        <div className="shrink-0 caption-4 font-mono text-[var(--text-metadata)]">
                          SOURCE PASSAGE
                          {matchedChunk?.section_reference &&
                          matchedChunk.section_reference.toLowerCase() !==
                            'unlabeled page'
                            ? ` · ${matchedChunk.section_reference}`
                            : ''}
                        </div>

                        {isLoadingChunks && (
                          <div
                            role="status"
                            className="p-3.5 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl caption-3 font-mono text-[var(--text-muted)] animate-pulse"
                          >
                            Loading persisted source passage for page{' '}
                            {selectedCitation.page}...
                          </div>
                        )}

                        {!isLoadingChunks && matchedChunk && (
                          <div className="flex-1 min-h-0 overflow-y-auto p-4 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-2xl font-mono caption-3 leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap">
                            {matchRange ? (
                              <>
                                {matchedChunk.content.slice(0, matchRange.start)}
                                <mark
                                  ref={highlightedMarkRef}
                                  className="bg-[var(--border-sand)]/30 text-[var(--text-primary)] px-1 rounded-sm"
                                >
                                  {matchedChunk.content.slice(
                                    matchRange.start,
                                    matchRange.end
                                  )}
                                </mark>
                                {matchedChunk.content.slice(matchRange.end)}
                              </>
                            ) : (
                              <>
                                <div className="mb-3 pb-3 border-b border-[var(--border-subtle)] text-[var(--text-primary)]">
                                  &ldquo;{selectedCitation.verbatimQuote}&rdquo;
                                </div>
                                {matchedChunk.content}
                              </>
                            )}
                          </div>
                        )}

                        {!isLoadingChunks && !matchedChunk && (
                          <div className="p-4 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-2xl space-y-2.5 overflow-y-auto">
                            <p className="font-mono caption-3 text-[var(--text-primary)]">
                              &ldquo;{selectedCitation.verbatimQuote}&rdquo;
                            </p>
                            <p className="caption-4 text-[var(--text-muted)]">
                              {unavailableError ||
                                `Surrounding source passage unavailable for page ${selectedCitation.page}.`}
                            </p>
                            {unavailableError && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleRetryChunkFetch(
                                    selectedCitation.documentId
                                  )
                                }
                                className="button-xsm py-1.5 px-2.5 bg-[var(--surface-card-inset)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)] hover:border-[var(--border-sand)]/50 cursor-pointer"
                              >
                                Retry loading passage
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="shrink-0 pt-1 flex items-center gap-2 caption-4 font-mono text-[var(--text-metadata)]">
                        <CheckCircle size={15} />
                        <span>
                          {matchRange
                            ? `Exact passage matched and highlighted on page ${selectedCitation.page}`
                            : matchedChunk
                              ? `Page ${selectedCitation.page} passage loaded`
                              : unavailableError
                                ? 'Citation metadata verified; full chunk preview unavailable'
                                : `Verbatim citation anchored to page ${selectedCitation.page}`}
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </aside>
            </>
          )}
        </div>
      )}

      {/* Staged Analysis Mode (scrollable inside fixed viewport) */}
      {activeMode === 'agents' && (
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-6">
          <div className="mx-auto max-w-[1320px] space-y-6">
            <form
              onSubmit={handleRunAgentPipeline}
              className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
              <div>
                <div className="caption-3 font-mono text-[var(--action-primary)]">
                  STAGED ANALYSIS · SINGLE MODEL CALL (LEGAL-FOCUSED DRAFT)
                </div>
                <h2 className="title-1 text-[var(--text-primary)] mt-1">
                  Generate a staged legal-analysis draft
                </h2>
              </div>
              <span className="caption-3 font-mono text-[var(--text-metadata)]">
                {agentTrace.executionMode === 'illustrative_sample'
                  ? 'Showing illustrative static preview until submitted.'
                  : 'Single structured model draft; review citations before relying on output.'}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <label htmlFor="agent-objective-input" className="sr-only">
                Research objective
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
                  ? 'Generating analysis...'
                  : 'Generate staged analysis'}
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

              <p className="caption-2 text-[var(--text-secondary)]">
                {agentTrace.executionMode === 'illustrative_sample'
                  ? 'The content below is illustrative frontend sample state, not a backend result.'
                  : 'This is a single-call model draft. Source verification, temporal validation, tool execution, and approval persistence are not implemented in this workflow.'}
              </p>

              {/* Staged model summary */}
              <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3">
                  <div className="caption-3 font-mono text-[var(--text-metadata)]">
                    01. SELECTED EVIDENCE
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

                <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3">
                  <div className="caption-3 font-mono text-[var(--text-metadata)]">
                    02. EXTRACTION SUMMARY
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

                <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3">
                  <div className="caption-3 font-mono text-[var(--text-metadata)]">
                    03. COMPARISON SUMMARY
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

                <div className="p-6 bg-[var(--surface-card-elevated)] border border-[var(--border-sand)]/30 rounded-3xl space-y-3">
                  <div className="caption-3 font-mono text-[var(--text-secondary)]">
                    04. VERIFICATION STATUS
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

                <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="caption-3 font-mono text-[var(--text-metadata)]">
                      05. REPORT DRAFT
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
                      Local review state:{' '}
                      <strong className="text-[var(--text-metadata)]">
                        {humanGateDecision}
                      </strong>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setHumanGateDecision('Marked reviewed')
                        }
                        className="flex-1 button-xsm py-2 px-3 text-[var(--text-primary)] bg-[var(--surface-card-elevated)] hover:opacity-90 border border-[var(--border-sand)]/30 rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                      >
                        Mark reviewed
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setHumanGateDecision('Rejected draft')
                        }
                        className="button-xsm py-2 px-3 text-[var(--text-secondary)] bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                      >
                        Reject draft
                      </button>
                    </div>
                  </div>
                </div>
              </div>
          </div>
        </div>
      )}
    </div>
  );
};
