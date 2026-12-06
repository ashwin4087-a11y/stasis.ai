/// <reference types="node" />

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  stasisApi,
  toIsoDateOrNull,
  toLegalDocument,
  type FindingComparisonResponse,
  type StoredDocument,
} from './api.ts';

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
