/// <reference types="node" />

import assert from 'node:assert/strict';
import test from 'node:test';

import type { CopilotCitation } from './api.ts';
import {
  findCitationMatchRange,
  formatCitationLocation,
  formatVerificationNotice,
  isEmptyScopedCollection,
  pruneDeletedDocumentFromChunkCache,
  pruneDeletedDocumentFromCollections,
  pruneDeletedDocumentIds,
  resolveCitationPassageMatch,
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

test('deleted document helpers prune chunk caches, collections, and scope IDs cleanly', () => {
  const cache = {
    'doc-1': { status: 'loaded', chunks: ['c1'] },
    'doc-2': { status: 'loaded', chunks: ['c2'] },
  };
  const nextCache = pruneDeletedDocumentFromChunkCache(cache, 'doc-1');
  assert.deepEqual(Object.keys(nextCache), ['doc-2']);
  assert.deepEqual(Object.keys(cache), ['doc-1', 'doc-2']);
  assert.equal(pruneDeletedDocumentFromChunkCache(cache, 'missing'), cache);

  const collections = [
    { id: 'col-1', name: 'Academic', documentIds: ['doc-1', 'doc-2'] },
    { id: 'col-2', name: 'Legal', documentIds: ['doc-3'] },
  ];
  const nextCollections = pruneDeletedDocumentFromCollections(
    collections,
    'doc-1'
  );
  assert.deepEqual(nextCollections[0].documentIds, ['doc-2']);
  assert.deepEqual(nextCollections[1].documentIds, ['doc-3']);
  assert.deepEqual(collections[0].documentIds, ['doc-1', 'doc-2']);

  assert.deepEqual(pruneDeletedDocumentIds(['doc-1', 'doc-2'], 'doc-1'), [
    'doc-2',
  ]);
});

test('isEmptyScopedCollection flags empty active collections while allowing all-documents mode', () => {
  assert.equal(isEmptyScopedCollection(null, []), false);
  assert.equal(isEmptyScopedCollection('col-1', []), true);
  assert.equal(isEmptyScopedCollection('col-1', ['doc-1']), false);
});

test('findCitationMatchRange matches exact, whitespace-wrapped, ligature, and split-word hyphen PDF lines', () => {
  const passage =
    'The dominant sequence transduction models rely on self-\nattention mechanisms and multi- plicative ef\ufb01cient layers.';
  const quote = 'rely on self-attention mechanisms';
  const match = findCitationMatchRange(passage, quote);
  assert.ok(match, 'expected hyphen-wrapped quote match');
  assert.equal(
    passage.slice(match.start, match.end),
    'rely on self-\nattention mechanisms'
  );

  const splitMatch = findCitationMatchRange(
    passage,
    'multiplicative efficient layers.'
  );
  assert.ok(splitMatch, 'expected split-word + ligature match');
  assert.equal(
    passage.slice(splitMatch.start, splitMatch.end),
    'multi- plicative ef\ufb01cient layers.'
  );

  assert.equal(findCitationMatchRange(passage, 'nonexistent quote'), null);
  assert.equal(findCitationMatchRange(passage, '   '), null);
});

test('resolveCitationPassageMatch matches exact chunks, same-page combined chunks, and avoids blind fallback', () => {
  const chunks = [
    {
      id: 'c-p2-a',
      page_number: 2,
      section_reference: 'Section 1',
      content: 'Recurrent models typically factor computation along',
    },
    {
      id: 'c-p2-b',
      page_number: 2,
      section_reference: 'Section 1',
      content: 'the symbol positions of the input and output sequences.',
    },
    {
      id: 'c-p3-a',
      page_number: 3,
      section_reference: 'Section 3',
      content: 'Scaled Dot-Product Attention computes softmax scores.',
    },
  ];

  // Single-chunk match on cited page
  const direct = resolveCitationPassageMatch(
    chunks,
    'computes softmax scores.',
    3
  );
  assert.equal(direct.chunk?.id, 'c-p3-a');
  assert.ok(direct.range);

  // Cross-chunk quote spanning two chunks on page 2
  const straddling = resolveCitationPassageMatch(
    chunks,
    'factor computation along the symbol positions',
    2
  );
  assert.equal(straddling.chunk?.id, 'c-p2-a-combined');
  assert.ok(straddling.range);
  assert.match(
    straddling.chunk!.content.slice(straddling.range.start, straddling.range.end),
    /factor computation along\s+the symbol positions/
  );

  // Missing quote returns null chunk and null range instead of guessing samePage[0]
  const missing = resolveCitationPassageMatch(
    chunks,
    'unrelated hallucinated passage',
    2
  );
  assert.equal(missing.chunk, null);
  assert.equal(missing.range, null);
});
