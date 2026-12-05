/// <reference types="node" />

import assert from 'node:assert/strict';
import test from 'node:test';

import type { CopilotCitation } from './api.ts';
import {
  formatCitationLocation,
  formatVerificationNotice,
  resolveInspectorSources,
  resolveSelectedCitationForResponse,
} from './copilotCitationState.ts';

const citationA: CopilotCitation = {
  documentId: 'a9cfc56b-2e7a-4e0a-9b47-d6f92d5e971f',
  documentTitle: 'attention-is-all-you-need',
  section: 'Section 1',
  page: 2,
  verbatimQuote:
    'The Transformer allows for significantly more parallelization.',
  roleInAnswer: 'Explains why recurrence was avoided.',
};

const citationB: CopilotCitation = {
  documentId: 'a9cfc56b-2e7a-4e0a-9b47-d6f92d5e971f',
  documentTitle: 'attention-is-all-you-need',
  section: 'Section 6.1',
  page: 8,
  verbatimQuote: 'establishing a new state-of-the-art BLEU score of 28.4.',
  roleInAnswer: 'Reports English-to-German BLEU score.',
};

test('resolveSelectedCitationForResponse selects first citation or clears to null on zero citations', () => {
  assert.deepEqual(resolveSelectedCitationForResponse([citationA]), citationA);
  assert.equal(resolveSelectedCitationForResponse([]), null);
});

test('resolveInspectorSources tracks the selected exchange and clears on latest abstention', () => {
  const exchanges = [
    { citations: [citationA, citationB] },
    { citations: [] },
  ];

  // After abstention clears selectedCitation to null, switcher sources must be empty.
  assert.deepEqual(resolveInspectorSources(exchanges, null), []);

  // Selecting an earlier citation restores that exchange's citation switcher list.
  assert.deepEqual(resolveInspectorSources(exchanges, citationB), [
    citationA,
    citationB,
  ]);
});

test('formatCitationLocation omits Unlabeled page placeholder and keeps real headings', () => {
  assert.equal(formatCitationLocation('Unlabeled page', 2, 'short'), 'p. 2');
  assert.equal(formatCitationLocation('unlabeled page', 8, 'full'), 'Page 8');
  assert.equal(formatCitationLocation(null, 3, 'short'), 'p. 3');
  assert.equal(
    formatCitationLocation('Section 6.1', 8, 'short'),
    'Section 6.1 · p. 8'
  );
  assert.equal(
    formatCitationLocation('Section 6.1', 8, 'full'),
    'Section 6.1 · Page 8'
  );
});

test('formatVerificationNotice replaces internal retrieval prompt labels cleanly', () => {
  const leakedSingular =
    'The BLEU score of 28.4 was achieved by the big Transformer model, as stated in Evidence Block 2.';
  assert.equal(
    formatVerificationNotice(leakedSingular, 1, false),
    'Grounded Answer Verification Passed: 1 citation verified verbatim against indexed source pages.'
  );

  const leakedPlural =
    'The provided verbatim quotes are directly from the selected evidence blocks and support the given answer.';
  assert.equal(
    formatVerificationNotice(leakedPlural, 2, false),
    'Grounded Answer Verification Passed: 2 citations verified verbatim against indexed source pages.'
  );

  assert.equal(
    formatVerificationNotice('Uses evidenceIndex 1', 0, true),
    'Abstained: No indexed source passages met grounded verification criteria.'
  );

  const cleanNotice = 'This answer is verified against indexed source pages.';
  assert.equal(formatVerificationNotice(cleanNotice, 1, false), cleanNotice);
});
