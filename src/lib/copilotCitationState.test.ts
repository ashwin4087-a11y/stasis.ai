/// <reference types="node" />

import assert from 'node:assert/strict';
import test from 'node:test';

import type { CopilotCitation } from './api.ts';
import { resolveSelectedCitationForResponse } from './copilotCitationState.ts';

test('resolveSelectedCitationForResponse selects first citation or clears to null on zero citations', () => {
  const previousCitation: CopilotCitation = {
    documentId: 'a9cfc56b-2e7a-4e0a-9b47-d6f92d5e971f',
    documentTitle: 'attention-is-all-you-need',
    section: 'Section 1',
    page: 2,
    verbatimQuote:
      'The Transformer allows for significantly more parallelization.',
    roleInAnswer: 'Explains why recurrence was avoided.',
  };

  assert.deepEqual(
    resolveSelectedCitationForResponse([previousCitation]),
    previousCitation
  );
  assert.equal(resolveSelectedCitationForResponse([]), null);
});
