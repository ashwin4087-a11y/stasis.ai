import type {
  LegalClaim,
  LegalDocument,
  ResearchDomain,
  StatutoryObligation,
} from '../types/stasis';

export function resolveApiEndpoints(configuredBaseUrl?: string): {
  apiBaseUrl: string;
  rootApiUrl: string;
} {
  const apiBaseUrl = (
    configuredBaseUrl?.trim() || 'http://localhost:8000/api/v1'
  ).replace(/\/+$/, '');
  const rootApiUrl = apiBaseUrl.replace(/\/api\/v1$/, '');
  return { apiBaseUrl, rootApiUrl };
}

const { apiBaseUrl: API_BASE_URL, rootApiUrl: ROOT_API_URL } =
  resolveApiEndpoints(import.meta.env?.VITE_STASIS_API_BASE_URL);
const configuredApiToken = (import.meta.env?.VITE_STASIS_API_TOKEN || '').trim();
let unauthorizedHandler: (() => void) | null = null;

export function registerUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export interface CopilotCitation {
  documentId: string;
  documentTitle: string;
  section: string;
  page: number;
  verbatimQuote: string;
  roleInAnswer: string;
}

export interface CopilotResponse {
  assumedDateUsed: string;
  abstentionTriggered: boolean;
  directStatutorySummary: string;
  contextualInference: string;
  citations: CopilotCitation[];
  verificationNotice: string;
}

export interface AgentWorkflowResponse {
  executionMode: 'single_model_call';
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
}

export interface DocumentComparisonRequest {
  baseDocumentId: string;
  targetDocumentId: string;
  includeUnchanged?: boolean;
}

export interface DocumentPassageRef {
  chunkId: string;
  pageNumber: number;
  sectionReference: string;
  content: string;
}

export interface PassageDiffSegment {
  kind: 'equal' | 'remove' | 'add';
  text: string;
}

export interface PassageDiffRecord {
  changeType: 'modified' | 'added' | 'removed' | 'unchanged';
  similarity: number | null;
  reordered: boolean;
  basePassage: DocumentPassageRef | null;
  targetPassage: DocumentPassageRef | null;
  diffSegments: PassageDiffSegment[];
}

export interface DocumentComparisonSummary {
  totalBaseChunks: number;
  totalTargetChunks: number;
  unchangedCount: number;
  modifiedCount: number;
  addedCount: number;
  removedCount: number;
}

export interface SimilarityThresholdsRecord {
  sequenceRatio: number;
  tokenJaccard: number;
  sameSectionSequenceRatio: number;
  sameSectionTokenJaccard: number;
}

export interface DocumentVersionComparisonResponse {
  baseDocument: StoredDocument;
  targetDocument: StoredDocument;
  relationship: 'same_family' | 'cross_document';
  documentFamily: string | null;
  similarityThresholds: SimilarityThresholdsRecord;
  summary: DocumentComparisonSummary;
  changes: PassageDiffRecord[];
}

export interface ClaimExtractionResponse {
  subject: string;
  action: string;
  object: string;
  modality: LegalClaim['modality'];
  timeConstraint: NonNullable<LegalClaim['timeConstraint']> | null;
  conditions: string[];
  exceptions: string[];
  numericalValues: LegalClaim['numericalValues'];
  applicableEntities: string[];
  verbatimQuote: string;
  verbatimVerified: boolean;
}

export interface PolicyAuditResponse {
  results: {
    obligationId: string;
    status:
      | 'Potential Gap Identified'
      | 'Aligned in Provided Policy'
      | 'Not Found in Provided Policy';
    policyExcerpt: string;
    gapExplanation: string;
  }[];
}

export interface StoredDocument {
  id: string;
  title: string;
  original_filename: string;
  sha256_checksum: string;
  page_count: number;
  domain?: ResearchDomain;
  jurisdiction: string | null;
  publication_date: string | null;
  commencement_date: string | null;
  effective_from: string | null;
  effective_until: string | null;
  created_at: string;
  document_family?: string | null;
  version_label?: string | null;
  version_number?: number | null;
  total_versions?: number | null;
  previous_version_id?: string | null;
  chunks?: {
    id: string;
    page_number: number;
    section_reference: string | null;
    content: string;
  }[];
}

export interface ComparisonProvisionInput {
  documentId: string;
  documentTitle: string;
  section: string;
  page: number;
  text: string;
  jurisdiction?: string | null;
  publicationDate?: string | null;
  commencementDate?: string | null;
  effectiveFrom?: string | null;
  effectiveUntil?: string | null;
}

export interface FindingComparisonRequest {
  provisionA: ComparisonProvisionInput;
  provisionB: ComparisonProvisionInput;
  asOfDate: string;
}

export interface FindingComparisonResponse {
  evidenceSufficient: boolean;
  semanticRelationship: 'contradiction' | 'entailment' | 'neutral';
  legalRelationship:
    | 'amendment'
    | 'exception'
    | 'supersession'
    | 'repeal'
    | 'none';
  outputLabel:
    | 'Potential contradiction detected'
    | 'Possible contradiction; legal context required'
    | 'No contradiction established'
    | 'Insufficient evidence';
  temporalApplicability: {
    sameJurisdiction: boolean | null;
    provisionAActive: boolean | null;
    provisionBActive: boolean | null;
    effectivePeriodsOverlap: boolean | null;
    asOfDate: string;
    explanation: string;
  };
  sources: {
    documentId: string;
    documentTitle: string;
    section: string;
    page: number;
  }[];
  explanation: string;
  uncertaintyNote: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function createStasisApiClient(options?: {
  apiBaseUrl?: string;
  apiToken?: string;
}) {
  const { apiBaseUrl, rootApiUrl } = options?.apiBaseUrl
    ? resolveApiEndpoints(options.apiBaseUrl)
    : { apiBaseUrl: API_BASE_URL, rootApiUrl: ROOT_API_URL };
  const apiToken = (options?.apiToken ?? configuredApiToken).trim();

  async function requestWithClient<TResponse>(
    url: string,
    init: RequestInit,
    requestOptions?: { skipUnauthorizedCallback?: boolean }
  ): Promise<TResponse> {
    const headers = new Headers(init.headers);
    if (!headers.has('X-Requested-With')) {
      headers.set('X-Requested-With', 'STASIS');
    }
    if (apiToken && !headers.has('X-Stasis-Api-Key')) {
      headers.set('X-Stasis-Api-Key', apiToken);
    }
    let response: globalThis.Response;
    try {
      response = await fetch(url, {
        ...init,
        headers,
        credentials: 'same-origin',
      });
    } catch {
      throw new Error(
        `Could not connect to the STASIS API at ${apiBaseUrl}. Check the FastAPI server and VITE_STASIS_API_BASE_URL.`
      );
    }
    return parseResponse<TResponse>(response, requestOptions);
  }

  function getJsonWithClient<TResponse>(path: string): Promise<TResponse> {
    return requestWithClient<TResponse>(
      `${apiBaseUrl}/${path.replace(/^\/+/, '')}`,
      { method: 'GET' }
    );
  }

  function postJsonWithClient<TResponse>(
    path: string,
    body: unknown
  ): Promise<TResponse> {
    return requestWithClient<TResponse>(
      `${apiBaseUrl}/${path.replace(/^\/+/, '')}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }
    );
  }

  return {
    listDocuments() {
      return getJsonWithClient<{ items: StoredDocument[] }>('documents/');
    },

    getDocumentChunks(documentId: string) {
      return getJsonWithClient<{
        items: NonNullable<StoredDocument['chunks']>;
      }>(`documents/${encodeURIComponent(documentId)}/chunks`);
    },

    deleteDocument(documentId: string) {
      return requestWithClient<{
        document_id: string;
        deleted: boolean;
        file_deleted: boolean;
      }>(`${apiBaseUrl}/documents/${encodeURIComponent(documentId)}`, {
        method: 'DELETE',
      });
    },

    uploadDocument(
      file: File,
      metadata: {
        domain?: ResearchDomain;
        jurisdiction: string;
        publicationDate: string;
        commencementDate: string;
        effectiveFrom: string;
        effectiveUntil: string;
      }
    ) {
      const body = new FormData();
      body.append('file', file);
      if (metadata.domain) body.append('domain', metadata.domain);
      if (metadata.jurisdiction) body.append('jurisdiction', metadata.jurisdiction);
      if (metadata.publicationDate) {
        body.append('publication_date', metadata.publicationDate);
      }
      if (metadata.commencementDate) {
        body.append('commencement_date', metadata.commencementDate);
      }
      if (metadata.effectiveFrom) body.append('effective_from', metadata.effectiveFrom);
      if (metadata.effectiveUntil) body.append('effective_until', metadata.effectiveUntil);
      return requestWithClient<StoredDocument>(
        `${apiBaseUrl}/documents/upload`,
        { method: 'POST', body }
      );
    },

    askCopilot(
      query: string,
      assumedDate: string,
      conversationHistory: { question: string; directStatutorySummary: string }[],
      options?: {
        domain?: ResearchDomain;
        documentIds?: string[];
      }
    ) {
      const payload: Record<string, unknown> = {
        query,
        assumedDate,
        conversationHistory,
      };
      if (options?.domain) {
        payload.domain = options.domain;
      }
      if (options?.documentIds !== undefined) {
        payload.documentIds = options.documentIds;
      }
      return postJsonWithClient<CopilotResponse>('copilot/', payload);
    },

    extractClaim(input: {
      documentTitle: string;
      section: string;
      page: number;
      rawText: string;
      jurisdiction: string;
    }) {
      return postJsonWithClient<ClaimExtractionResponse>('claims/extract', input);
    },

    auditPolicy(
      policyText: string,
      obligations: StatutoryObligation[]
    ): Promise<PolicyAuditResponse> {
      return postJsonWithClient<PolicyAuditResponse>('policy-audit/', {
        policyText,
        obligations: obligations.map((obligation) => ({
          obligationId: obligation.id,
          title: obligation.title,
          applicabilityThreshold: obligation.applicabilityThreshold,
          deadline: obligation.deadline,
          sourceSection: obligation.sourceSection,
          verbatimText: obligation.verbatimText,
        })),
      });
    },

    runWorkflow(
      researchObjective: string,
      assumedDate: string,
      options?: {
        domain?: ResearchDomain;
        documentIds?: string[];
      }
    ) {
      const payload: Record<string, unknown> = {
        researchObjective,
        assumedDate,
      };
      if (options?.domain) {
        payload.domain = options.domain;
      }
      if (options?.documentIds !== undefined) {
        payload.documentIds = options.documentIds;
      }
      return postJsonWithClient<AgentWorkflowResponse>('agent-workflow/', payload);
    },

    compareFindings(input: FindingComparisonRequest) {
      return postJsonWithClient<FindingComparisonResponse>('findings/compare', input);
    },

    compareDocumentVersions(input: DocumentComparisonRequest) {
      return postJsonWithClient<DocumentVersionComparisonResponse>(
        'documents/compare',
        input
      );
    },

    probeHealth(target: 'root' | 'v1') {
      const url =
        target === 'root' ? `${rootApiUrl}/health` : `${apiBaseUrl}/health`;
      return requestWithClient<Record<string, unknown>>(url, { method: 'GET' });
    },

    async getAuthSession(): Promise<{
      evaluatorMode: boolean;
      role: 'evaluator' | null;
    }> {
      const url = `${rootApiUrl}/api/auth/session`;
      let response: globalThis.Response;
      try {
        response = await fetch(url, {
          method: 'GET',
          headers: { 'X-Requested-With': 'STASIS' },
          credentials: 'same-origin',
        });
      } catch {
        throw new Error(
          `Could not connect to the STASIS API at ${apiBaseUrl}.`
        );
      }
      if (response.status === 404) {
        return { evaluatorMode: false, role: null };
      }
      if (response.status === 401) {
        return { evaluatorMode: true, role: null };
      }
      const payload = await parseResponse<{ role?: string }>(response, {
        skipUnauthorizedCallback: true,
      });
      return {
        evaluatorMode: true,
        role: payload.role === 'evaluator' ? 'evaluator' : null,
      };
    },

    loginEvaluator(password: string) {
      return requestWithClient<{ role: string }>(
        `${rootApiUrl}/api/auth/login`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        },
        { skipUnauthorizedCallback: true }
      );
    },

    logoutEvaluator() {
      return requestWithClient<{ status: string }>(
        `${rootApiUrl}/api/auth/logout`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        },
        { skipUnauthorizedCallback: true }
      );
    },
  };
}

export const stasisApi = createStasisApiClient();

async function parseResponse<TResponse>(
  response: globalThis.Response,
  options?: { skipUnauthorizedCallback?: boolean }
): Promise<TResponse> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (response.status === 401) {
      if (!options?.skipUnauthorizedCallback) {
        unauthorizedHandler?.();
      }
      throw new Error(
        'Authentication required (HTTP 401). Please sign in or check reverse-proxy X-Stasis-Api-Key injection.'
      );
    }
    throw new Error(`STASIS API returned invalid JSON (HTTP ${response.status}).`);
  }
  if (!response.ok) {
    const detail = isRecord(payload) ? payload.detail : undefined;
    const message = Array.isArray(detail)
      ? detail
          .map((item) =>
            isRecord(item) && typeof item.msg === 'string'
              ? item.msg
              : 'Invalid request'
          )
          .join('; ')
      : typeof detail === 'string'
        ? detail
        : undefined;
    if (response.status === 401) {
      if (options?.skipUnauthorizedCallback) {
        throw new Error(message || 'Invalid credentials');
      }
      unauthorizedHandler?.();
      const detailPrefix = message ? `${message} ` : '';
      throw new Error(
        `Authentication required (HTTP 401): ${detailPrefix}Sign in or ensure the reverse proxy injects X-Stasis-Api-Key.`
      );
    }
    throw new Error(
      message || `STASIS API request failed (HTTP ${response.status}).`
    );
  }
  return payload as TResponse;
}

/**
 * Extract an unambiguous leading ISO date (YYYY-MM-DD) from document metadata strings
 * that may contain statutory annotations (e.g. "2025-08-01 (via S.O. 2891(E))"),
 * returning null for ambiguous multi-date or non-date values.
 */
export function toIsoDateOrNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const matches = trimmed.match(/\b\d{4}-\d{2}-\d{2}\b/g);
  if (!matches || matches.length !== 1) return null;
  return trimmed.startsWith(matches[0]) ? matches[0] : null;
}

export function toLegalDocument(stored: StoredDocument): LegalDocument {
  const dateRange = stored.effective_from
    ? `[${stored.effective_from}, ${stored.effective_until || '∞'})`
    : null;
  return {
    id: stored.id,
    title: stored.title,
    type: 'Uploaded PDF',
    domain: stored.domain || 'legal',
    jurisdiction: stored.jurisdiction || 'Unknown',
    authority: 'Not provided',
    publicationDate: stored.publication_date,
    commencementDate: stored.commencement_date,
    effectivePeriod: dateRange,
    version: stored.version_label || 'Indexed PDF',
    documentFamily: stored.document_family ?? null,
    versionNumber: stored.version_number ?? null,
    totalVersions: stored.total_versions ?? null,
    previousVersionId: stored.previous_version_id ?? null,
    checksum: `sha256:${stored.sha256_checksum}`,
    pageCount: stored.page_count,
    language: 'Not detected',
    ocrMethod: 'PyMuPDF text extraction',
    provisions: (stored.chunks || []).map((chunk) => ({
      id: chunk.id,
      docId: stored.id,
      section: chunk.section_reference || 'Unlabeled page',
      title: chunk.section_reference || 'Extracted passage',
      page: chunk.page_number,
      text: chunk.content,
      effectiveFrom: stored.effective_from || '',
      effectiveUntil: stored.effective_until,
      status: 'Unknown',
    })),
  };
}

export interface DocumentComparisonRequest {
  baseDocumentId: string;
  targetDocumentId: string;
  includeUnchanged?: boolean;
}

export interface DocumentPassageRef {
  chunkId: string;
  pageNumber: number;
  sectionReference: string;
  content: string;
}

export interface PassageDiffSegment {
  kind: 'equal' | 'remove' | 'add';
  text: string;
}

export interface PassageDiffRecord {
  changeType: 'modified' | 'added' | 'removed' | 'unchanged';
  similarity: number | null;
  reordered: boolean;
  basePassage: DocumentPassageRef | null;
  targetPassage: DocumentPassageRef | null;
  diffSegments: PassageDiffSegment[];
}

export interface DocumentComparisonSummary {
  totalBaseChunks: number;
  totalTargetChunks: number;
  unchangedCount: number;
  modifiedCount: number;
  addedCount: number;
  removedCount: number;
}

export interface SimilarityThresholdsRecord {
  sequenceRatio: number;
  tokenJaccard: number;
  sameSectionSequenceRatio: number;
  sameSectionTokenJaccard: number;
}

export interface DocumentVersionComparisonResponse {
  baseDocument: StoredDocument;
  targetDocument: StoredDocument;
  relationship: 'same_family' | 'cross_document';
  documentFamily: string | null;
  similarityThresholds: SimilarityThresholdsRecord;
  summary: DocumentComparisonSummary;
  changes: PassageDiffRecord[];
}
