/// <reference types="node" />

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createStasisApiClient,
  registerUnauthorizedHandler,
  resolveApiEndpoints,
  stasisApi,
  toIsoDateOrNull,
  toLegalDocument,
  type DocumentVersionComparisonResponse,
  type FindingComparisonResponse,
  type StoredDocument,
} from './api.ts';
import {
  pickDefaultVersionPair,
  resolveDocumentVersionLookup,
} from './documentVersions.ts';

test('toLegalDocument preserves persisted domain metadata and defaults missing domain to legal', () => {
  const baseStored: StoredDocument = {
    id: 'doc-academic-1',
    title: 'attention-is-all-you-need',
    original_filename: 'attention-is-all-you-need.pdf',
    domain: 'academic',
    jurisdiction: 'Academic ML',
    publication_date: '2017-06-12',
    commencement_date: null,
    effective_from: null,
    effective_until: null,
    page_count: 15,
    sha256_checksum: 'abc123',
    created_at: '2026-12-01T00:00:00Z',
    chunks: [
      {
        id: 'chunk-1',
        page_number: 1,
        section_reference: null,
        content: 'The dominant sequence transduction models...',
      },
    ],
  };

  const academicDoc = toLegalDocument(baseStored);
  assert.equal(academicDoc.domain, 'academic');
  assert.equal(academicDoc.checksum, 'sha256:abc123');
  assert.equal(academicDoc.provisions[0].section, 'Unlabeled page');

  const withoutDomain: StoredDocument = { ...baseStored, domain: undefined };
  assert.equal(toLegalDocument(withoutDomain).domain, 'legal');
});

test('stasisApi.compareFindings posts payload to /findings/compare and surfaces backend errors', async () => {
  const originalFetch = globalThis.fetch;
  try {
    const calls: { url: string; method?: string; body?: string }[] = [];
    const mockPayload: FindingComparisonResponse = {
      evidenceSufficient: true,
      semanticRelationship: 'contradiction',
      legalRelationship: 'amendment',
      outputLabel: 'Potential contradiction detected',
      temporalApplicability: {
        sameJurisdiction: true,
        provisionAActive: true,
        provisionBActive: true,
        effectivePeriodsOverlap: true,
        asOfDate: '2026-01-01',
        explanation: 'Both instruments overlap on 2026-01-01.',
      },
      sources: [
        {
          documentId: 'doc-a',
          documentTitle: 'Doc A',
          section: 'Section 1',
          page: 2,
        },
        {
          documentId: 'doc-b',
          documentTitle: 'Doc B',
          section: 'Clause 4',
          page: 1,
        },
      ],
      explanation: 'Deadline differs between Clause A and Clause B.',
      uncertaintyNote: '',
    };

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method,
        body: typeof init?.body === 'string' ? init.body : undefined,
      });
      return new Response(JSON.stringify(mockPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const requestPayload = {
      asOfDate: '2026-01-01',
      provisionA: {
        documentId: 'doc-a',
        documentTitle: 'Doc A',
        section: 'Section 1',
        page: 2,
        text: 'Passage A',
      },
      provisionB: {
        documentId: 'doc-b',
        documentTitle: 'Doc B',
        section: 'Clause 4',
        page: 1,
        text: 'Passage B',
      },
    };

    const result = await stasisApi.compareFindings(requestPayload);

    assert.equal(result.outputLabel, 'Potential contradiction detected');
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/api\/v1\/findings\/compare$/);
    assert.equal(calls[0].method, 'POST');
    assert.match(calls[0].body || '', /"asOfDate":"2026-01-01"/);

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ detail: 'Model comparison unavailable' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    await assert.rejects(
      () => stasisApi.compareFindings(requestPayload),
      /Model comparison unavailable/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('stasisApi.probeHealth hits root vs v1 endpoints and deleteDocument encodes documentId', async () => {
  const originalFetch = globalThis.fetch;
  try {
    const requestedUrls: { url: string; method?: string }[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requestedUrls.push({ url: String(input), method: init?.method });
      return new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    await stasisApi.probeHealth('root');
    await stasisApi.probeHealth('v1');
    await stasisApi.deleteDocument('doc/with space');
    await stasisApi.runWorkflow('Inspect scaling', '2026-12-05', {
      domain: 'academic',
      documentIds: ['paper-1'],
    });

    assert.equal(requestedUrls[0].url, 'http://localhost:8000/health');
    assert.equal(requestedUrls[0].method, 'GET');
    assert.equal(requestedUrls[1].url, 'http://localhost:8000/api/v1/health');
    assert.equal(requestedUrls[1].method, 'GET');
    assert.equal(
      requestedUrls[2].url,
      'http://localhost:8000/api/v1/documents/doc%2Fwith%20space'
    );
    assert.equal(requestedUrls[2].method, 'DELETE');
    assert.equal(requestedUrls[3].url, 'http://localhost:8000/api/v1/agent-workflow/');
    assert.equal(requestedUrls[3].method, 'POST');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('toIsoDateOrNull extracts unambiguous leading ISO dates and drops multi-date annotations', () => {
  assert.equal(toIsoDateOrNull('2025-08-01'), '2025-08-01');
  assert.equal(toIsoDateOrNull('2025-08-01 (via S.O. 2891(E))'), '2025-08-01');
  assert.equal(
    toIsoDateOrNull('2020-12-18 (Partial) / 2025-04-01 (Full)'),
    null
  );
  assert.equal(toIsoDateOrNull('Dates unspecified'), null);
  assert.equal(toIsoDateOrNull(''), null);
  assert.equal(toIsoDateOrNull(null), null);
});

test('toLegalDocument maps resolved version lineage and defaults standalone PDFs to Indexed PDF', () => {
  const versionedStored: StoredDocument = {
    id: 'doc-v2',
    title: 'policy-handbook-v2',
    original_filename: 'policy-handbook-v2.pdf',
    sha256_checksum: 'def456',
    page_count: 8,
    domain: 'legal',
    jurisdiction: 'Central',
    publication_date: null,
    commencement_date: null,
    effective_from: null,
    effective_until: null,
    created_at: '2026-12-06T00:00:00Z',
    document_family: 'policy handbook',
    version_label: 'v2',
    version_number: 2,
    total_versions: 2,
    previous_version_id: 'doc-v1',
    chunks: [],
  };

  const v2 = toLegalDocument(versionedStored);
  assert.equal(v2.version, 'v2');
  assert.equal(v2.documentFamily, 'policy handbook');
  assert.equal(v2.versionNumber, 2);
  assert.equal(v2.totalVersions, 2);
  assert.equal(v2.previousVersionId, 'doc-v1');

  const standalone = toLegalDocument({
    ...versionedStored,
    id: 'doc-solo',
    version_label: null,
    document_family: null,
    version_number: null,
    total_versions: 1,
    previous_version_id: null,
  });
  assert.equal(standalone.version, 'Indexed PDF');
  assert.equal(standalone.previousVersionId, null);
});

test('resolveDocumentVersionLookup and pickDefaultVersionPair resolve live versions before sample fallback', () => {
  const liveDocs = [
    toLegalDocument({
      id: 'live-v1',
      title: 'charter-v1',
      original_filename: 'charter-v1.pdf',
      sha256_checksum: '111',
      page_count: 4,
      domain: 'legal',
      jurisdiction: null,
      publication_date: null,
      commencement_date: null,
      effective_from: null,
      effective_until: null,
      created_at: '2026-12-01T00:00:00Z',
      version_label: 'v1',
      version_number: 1,
      total_versions: 2,
      previous_version_id: null,
    }),
    toLegalDocument({
      id: 'live-v2',
      title: 'charter-v2',
      original_filename: 'charter-v2.pdf',
      sha256_checksum: '222',
      page_count: 5,
      domain: 'legal',
      jurisdiction: null,
      publication_date: null,
      commencement_date: null,
      effective_from: null,
      effective_until: null,
      created_at: '2026-12-02T00:00:00Z',
      version_label: 'v2',
      version_number: 2,
      total_versions: 2,
      previous_version_id: 'live-v1',
    }),
  ];
  const sampleDocs = [
    {
      ...liveDocs[0],
      id: 'DOC-001',
      type: 'Act',
      version: 'v1.0 (Principal Act)',
    },
  ];

  assert.deepEqual(
    resolveDocumentVersionLookup('live-v2', liveDocs, sampleDocs),
    {
      version: 'v2',
      verified: true,
    }
  );
  assert.deepEqual(
    resolveDocumentVersionLookup('DOC-001', liveDocs, sampleDocs),
    {
      version: 'v1.0 (Principal Act)',
      verified: true,
    }
  );
  assert.deepEqual(
    resolveDocumentVersionLookup('missing-doc-id', liveDocs, sampleDocs),
    {
      version: 'Indexed PDF',
      verified: false,
    }
  );
  assert.deepEqual(pickDefaultVersionPair(liveDocs), {
    baseId: 'live-v1',
    targetId: 'live-v2',
  });
});

test('stasisApi.compareDocumentVersions posts to /documents/compare and propagates missing document errors', async () => {
  const originalFetch = globalThis.fetch;
  try {
    const calls: { url: string; method?: string; body?: string }[] = [];
    const mockDiff: DocumentVersionComparisonResponse = {
      baseDocument: {
        id: 'doc-v1',
        title: 'charter-v1',
        original_filename: 'charter-v1.pdf',
        sha256_checksum: '111',
        page_count: 2,
        domain: 'legal',
        jurisdiction: null,
        publication_date: null,
        commencement_date: null,
        effective_from: null,
        effective_until: null,
        created_at: '2026-12-01T00:00:00Z',
        version_label: 'v1',
      },
      targetDocument: {
        id: 'doc-v2',
        title: 'charter-v2',
        original_filename: 'charter-v2.pdf',
        sha256_checksum: '222',
        page_count: 2,
        domain: 'legal',
        jurisdiction: null,
        publication_date: null,
        commencement_date: null,
        effective_from: null,
        effective_until: null,
        created_at: '2026-12-02T00:00:00Z',
        version_label: 'v2',
      },
      relationship: 'same_family',
      documentFamily: 'charter',
      similarityThresholds: {
        sequenceRatio: 0.6,
        tokenJaccard: 0.45,
        sameSectionSequenceRatio: 0.45,
        sameSectionTokenJaccard: 0.35,
      },
      summary: {
        totalBaseChunks: 2,
        totalTargetChunks: 2,
        unchangedCount: 1,
        modifiedCount: 1,
        addedCount: 0,
        removedCount: 0,
      },
      changes: [
        {
          changeType: 'modified',
          similarity: 0.85,
          reordered: false,
          basePassage: {
            chunkId: 'chunk-base-1',
            pageNumber: 1,
            sectionReference: 'Section 1',
            content: 'Notice period is 30 days.',
          },
          targetPassage: {
            chunkId: 'chunk-target-1',
            pageNumber: 1,
            sectionReference: 'Section 1',
            content: 'Notice period is 45 days.',
          },
          diffSegments: [
            { kind: 'equal', text: 'Notice period is ' },
            { kind: 'remove', text: '30' },
            { kind: 'add', text: '45' },
            { kind: 'equal', text: ' days.' },
          ],
        },
      ],
    };

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method,
        body: typeof init?.body === 'string' ? init.body : undefined,
      });
      return new Response(JSON.stringify(mockDiff), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const response = await stasisApi.compareDocumentVersions({
      baseDocumentId: 'doc-v1',
      targetDocumentId: 'doc-v2',
      includeUnchanged: false,
    });
    assert.equal(calls[0].url, 'http://localhost:8000/api/v1/documents/compare');
    assert.equal(calls[0].method, 'POST');
    assert.equal(response.relationship, 'same_family');
    assert.equal(response.changes[0].basePassage?.chunkId, 'chunk-base-1');

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ detail: "Document 'missing-id' was not found." }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    await assert.rejects(
      () =>
        stasisApi.compareDocumentVersions({
          baseDocumentId: 'missing-id',
          targetDocumentId: 'doc-v2',
        }),
      /missing-id/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('same-origin proxy base URL resolves /health and /api/v1/health without sending browser secrets', async () => {
  assert.deepEqual(resolveApiEndpoints('/api/v1'), {
    apiBaseUrl: '/api/v1',
    rootApiUrl: '',
  });
  assert.deepEqual(resolveApiEndpoints('/stasis/api/v1/'), {
    apiBaseUrl: '/stasis/api/v1',
    rootApiUrl: '/stasis',
  });

  const originalFetch = globalThis.fetch;
  try {
    const requests: { url: string; headers: Headers }[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: String(input),
        headers: new Headers(init?.headers),
      });
      return new Response(JSON.stringify({ status: 'ok', items: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const proxyClient = createStasisApiClient({ apiBaseUrl: '/api/v1' });
    await proxyClient.probeHealth('root');
    await proxyClient.probeHealth('v1');
    await proxyClient.listDocuments();

    assert.equal(requests[0].url, '/health');
    assert.equal(requests[1].url, '/api/v1/health');
    assert.equal(requests[2].url, '/api/v1/documents/');
    assert.equal(requests[0].headers.has('X-Stasis-Api-Key'), false);
    assert.equal(requests[2].headers.has('X-Stasis-Api-Key'), false);

    // Optional local dev token attaches X-Stasis-Api-Key; HTTP 401 guidance never leaks it.
    const devTokenClient = createStasisApiClient({
      apiBaseUrl: '/api/v1',
      apiToken: 'local-dev-secret',
    });
    await devTokenClient.listDocuments();
    assert.equal(requests[3].headers.get('X-Stasis-Api-Key'), 'local-dev-secret');

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ detail: 'Invalid or missing API key.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    await assert.rejects(
      () => proxyClient.listDocuments(),
      (error: Error) => {
        assert.match(error.message, /HTTP 401/);
        assert.match(error.message, /X-Stasis-Api-Key/);
        assert.match(error.message, /reverse proxy/i);
        assert.doesNotMatch(error.message, /local-dev-secret/);
        return true;
      }
    );

    globalThis.fetch = (async () =>
      new Response('<html>Unauthorized</html>', {
        status: 401,
        headers: { 'Content-Type': 'text/html' },
      })) as typeof fetch;

    await assert.rejects(
      () => proxyClient.listDocuments(),
      /Authentication required \(HTTP 401\).*X-Stasis-Api-Key/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('evaluator session auth methods handle 404/401/200 and trigger unauthorized redirect callback', async () => {
  const originalFetch = globalThis.fetch;
  let unauthorizedCount = 0;
  registerUnauthorizedHandler(() => {
    unauthorizedCount += 1;
  });

  try {
    const client = createStasisApiClient({ apiBaseUrl: '/api/v1' });

    // Non-evaluator mode (GET /api/auth/session -> 404)
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ detail: 'Not Found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;
    assert.deepEqual(await client.getAuthSession(), {
      evaluatorMode: false,
      role: null,
    });

    // Evaluator mode unauthenticated (401 -> login required without triggering loop)
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ detail: 'Authentication required.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;
    assert.deepEqual(await client.getAuthSession(), {
      evaluatorMode: true,
      role: null,
    });
    assert.equal(unauthorizedCount, 0);

    // Failed evaluator login throws generic message without triggering unauthorized callback
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ detail: 'Invalid credentials' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;
    await assert.rejects(() => client.loginEvaluator('bad-pw'), /Invalid credentials/);
    assert.equal(unauthorizedCount, 0);

    // Authenticated session + same-origin credentials + CSRF header on API call
    const recorded: { url: string; credentials?: RequestCredentials; csrf?: string | null }[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      recorded.push({
        url: String(input),
        credentials: init?.credentials,
        csrf: headers.get('X-Requested-With'),
      });
      return new Response(JSON.stringify({ role: 'evaluator' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const loginRes = await client.loginEvaluator('valid-20-character-password');
    assert.equal(loginRes.role, 'evaluator');
    assert.equal(recorded[0].url, '/api/auth/login');
    assert.equal(recorded[0].credentials, 'same-origin');
    assert.equal(recorded[0].csrf, 'STASIS');

    // Subsequent 401 on business API triggers unauthorized redirect handler
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ detail: 'Authentication required.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;
    await assert.rejects(() => client.listDocuments(), /HTTP 401/);
    assert.equal(unauthorizedCount, 1);
  } finally {
    registerUnauthorizedHandler(null);
    globalThis.fetch = originalFetch;
  }
});
