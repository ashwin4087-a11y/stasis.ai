import type {
  LegalClaim,
  LegalDocument,
  ResearchDomain,
  StatutoryObligation,
} from '../types/stasis';

const configuredBaseUrl = import.meta.env.VITE_STASIS_API_BASE_URL;
const API_BASE_URL = (
  configuredBaseUrl || 'http://localhost:8000/api/v1'
).replace(/\/+$/, '');
const configuredApiToken = (import.meta.env.VITE_STASIS_API_TOKEN || '').trim();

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
  jurisdiction: string | null;
  publication_date: string | null;
  commencement_date: string | null;
  effective_from: string | null;
  effective_until: string | null;
  created_at: string;
  chunks?: {
    id: string;
    page_number: number;
    section_reference: string | null;
    content: string;
  }[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

async function postJson<TResponse>(
  path: string,
  body: unknown
): Promise<TResponse> {
  return requestJson(
    `${API_BASE_URL}/${path.replace(/^\/+/, '')}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );
}

export const stasisApi = {
  listDocuments() {
    return getJson<{ items: StoredDocument[] }>('documents/');
  },

  getDocumentChunks(documentId: string) {
    return getJson<{
      items: NonNullable<StoredDocument['chunks']>;
    }>(`documents/${encodeURIComponent(documentId)}/chunks`);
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
    return requestJson<StoredDocument>(
      `${API_BASE_URL}/documents/upload`,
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
    return postJson<CopilotResponse>('copilot/', payload);
  },

  extractClaim(input: {
    documentTitle: string;
    section: string;
    page: number;
    rawText: string;
    jurisdiction: string;
  }) {
    return postJson<ClaimExtractionResponse>('claims/extract', input);
  },

  auditPolicy(
    policyText: string,
    obligations: StatutoryObligation[]
  ): Promise<PolicyAuditResponse> {
    return postJson<PolicyAuditResponse>('policy-audit/', {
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

  runWorkflow(researchObjective: string, assumedDate: string) {
    return postJson<AgentWorkflowResponse>('agent-workflow/', {
      researchObjective,
      assumedDate,
    });
  },
};

async function requestJson<TResponse>(
  url: string,
  init: RequestInit
): Promise<TResponse> {
  const headers = new Headers(init.headers);
  if (configuredApiToken && !headers.has('X-Stasis-Api-Key')) {
    headers.set('X-Stasis-Api-Key', configuredApiToken);
  }
  let response: globalThis.Response;
  try {
    response = await fetch(url, { ...init, headers });
  } catch {
    throw new Error(
      `Could not connect to the STASIS API at ${API_BASE_URL}. Check the FastAPI server and VITE_STASIS_API_BASE_URL.`
    );
  }
  return parseResponse<TResponse>(response);
}

async function parseResponse<TResponse>(
  response: globalThis.Response
): Promise<TResponse> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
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
    throw new Error(
      message || `STASIS API request failed (HTTP ${response.status}).`
    );
  }
  return payload as TResponse;
}

async function getJson<TResponse>(path: string): Promise<TResponse> {
  return requestJson<TResponse>(`${API_BASE_URL}/${path.replace(/^\/+/, '')}`, {
    method: 'GET',
  });
}

export function toLegalDocument(stored: StoredDocument): LegalDocument {
  const dateRange = stored.effective_from
    ? `[${stored.effective_from}, ${stored.effective_until || '∞'})`
    : null;
  return {
    id: stored.id,
    title: stored.title,
    type: 'Uploaded PDF',
    jurisdiction: stored.jurisdiction || 'Unknown',
    authority: 'Not provided',
    publicationDate: stored.publication_date,
    commencementDate: stored.commencement_date,
    effectivePeriod: dateRange,
    version: 'Uploaded source',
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
