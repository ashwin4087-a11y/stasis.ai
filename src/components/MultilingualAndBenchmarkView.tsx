import React, { useState } from 'react';
import { MultilingualGazetteItem, BenchmarkPair } from '../types/stasis';
import {
  ViewPreviewState,
  WorkspaceStateToolbar,
  WorkspaceSkeleton,
  WorkspaceEmptyState,
  WorkspaceErrorState,
  getDocumentVersionById,
} from './shared/WorkspaceStates';

interface MultilingualAndBenchmarkViewProps {
  multilingualItems: MultilingualGazetteItem[];
  benchmarkPairs: BenchmarkPair[];
}

export const MultilingualAndBenchmarkView: React.FC<
  MultilingualAndBenchmarkViewProps
> = ({ multilingualItems, benchmarkPairs }) => {
  const [viewState, setViewState] = useState<ViewPreviewState>('ready');
  const [activeSubTab, setActiveSubTab] = useState<
    'multilingual' | 'benchmark'
  >('benchmark');
  const [selectedGazetteId, setSelectedGazetteId] = useState<string>(
    multilingualItems[0]?.id || 'ML-001'
  );

  const activeGazette =
    multilingualItems.find((m) => m.id === selectedGazetteId) ||
    multilingualItems[0];

  return (
    <div className="space-y-6">
      {/* Header & Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div>
          <div className="caption-3 font-mono text-[var(--text-metadata)] mb-1">
            CAPABILITY 08 & EVALUATION PROTOCOL · MULTILINGUAL SCANNED GAZETTE
            OCR & FROZEN BENCHMARK
          </div>
          <h1 className="heading-4 text-[var(--text-primary)]">
            Benchmark evaluation methodology and multilingual Indian gazette
            OCR.
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl">
          <button
            type="button"
            onClick={() => setActiveSubTab('benchmark')}
            className={`button-xsm py-2 px-3 rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
              activeSubTab === 'benchmark'
                ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border border-[var(--border-sand)]/30'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-card-inset)]'
            }`}
          >
            Evaluation protocol & benchmark pairs
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('multilingual')}
            className={`button-xsm py-2 px-3 rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
              activeSubTab === 'multilingual'
                ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border border-[var(--border-sand)]/30'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-card-inset)]'
            }`}
          >
            08. Multilingual & scanned gazette OCR
          </button>
        </div>
      </div>

      <WorkspaceStateToolbar
        viewState={viewState}
        onChangeState={setViewState}
      />

      {viewState === 'loading' && <WorkspaceSkeleton variant="table-split" />}

      {viewState === 'empty' && (
        <WorkspaceEmptyState
          title="No benchmark pairs or multilingual gazettes loaded"
          description="Load the Horizon 1 evaluation manifest (data/benchmark/manifest.json) or select a scanned Tamil Nadu Gazette extract to inspect cross language alignment."
          actionLabel="Load evaluation dataset"
          onAction={() => setViewState('ready')}
        />
      )}

      {viewState === 'error' && (
        <WorkspaceErrorState
          title="PaddleOCR layout segmentation or benchmark manifest check failed"
          explanation="A two column scanned gazette page could not be aligned with its Central counterpart provision."
          nextStep="Restore the verified Gazette OCR extraction or inspect the benchmark manifest."
          onRetry={() => setViewState('ready')}
        />
      )}

      {viewState === 'ready' && (
        <>
          {/* EVALUATION METHODOLOGY & CENTRAL EXPERIMENT (Strictly aligned with docs/evaluation-methodology.md) */}
          {activeSubTab === 'benchmark' && (
            <div className="space-y-6">
              {/* Central Experiment Comparison Matrix */}
              <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
                  <div>
                    <div className="caption-3 font-mono text-[var(--action-primary)]">
                      CENTRAL RESEARCH EXPERIMENT · DOCS/EVALUATION
                      METHODOLOGY.MD · VERSION 0.1.0 HORIZON 1
                    </div>
                    <h2 className="title-1 text-[var(--text-primary)] mt-1">
                      Planned evaluation protocol: structured legal claims plus
                      temporal context vs Baselines A and B
                    </h2>
                  </div>
                  <span className="caption-3 font-mono text-[var(--text-metadata)]">
                    Split policy: instrument_level_isolation · Target pairs: 30
                  </span>
                </div>

                {/* Planned vs Completed Evaluation Notice */}
                <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-2">
                  <div className="caption-3 font-mono text-[var(--text-metadata)]">
                    EVALUATION STATUS & PROVENANCE INTEGRITY
                  </div>
                  <p className="body-6 text-[var(--text-secondary)]">
                    Per{' '}
                    <code className="font-mono text-[var(--text-primary)]">
                      docs/evaluation-methodology.md
                    </code>
                    , ground truth pairs reside in{' '}
                    <code className="font-mono text-[var(--text-primary)]">
                      data/benchmark/
                    </code>{' '}
                    and the{' '}
                    <code className="font-mono text-[var(--text-primary)]">
                      benchmark_pairs
                    </code>{' '}
                    table, strictly isolated from model predictions (
                    <code className="font-mono text-[var(--text-primary)]">model_runs</code>
                    ). Empirical metric cells below use placeholders until formal
                    frozen benchmark runs are completed.
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse caption-2 font-mono">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-card-inset)] text-[var(--text-metadata)]">
                        <th className="py-3 px-4">System architecture</th>
                        <th className="py-3 px-4 text-right">
                          Precision (planned)
                        </th>
                        <th className="py-3 px-4 text-right">
                          Recall (planned)
                        </th>
                        <th className="py-3 px-4 text-right">
                          F1 score (planned)
                        </th>
                        <th className="py-3 px-4 text-right">
                          Verbatim citation check
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--text-secondary)]">
                      <tr>
                        <td className="py-3 px-4 font-sans title-4 text-[var(--text-primary)]">
                          Baseline A · Direct LLM comparison of two raw legal
                          passages
                        </td>
                        <td className="py-3 px-4 text-right">
                          {'{{baseline_a_precision}}'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {'{{baseline_a_recall}}'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {'{{baseline_a_f1}}'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          Unenforced raw prompt
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 px-4 font-sans title-4 text-[var(--text-primary)]">
                          Baseline B · Standard vector RAG retrieval + direct
                          LLM classification
                        </td>
                        <td className="py-3 px-4 text-right">
                          {'{{baseline_b_precision}}'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {'{{baseline_b_recall}}'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {'{{baseline_b_f1}}'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          Chunk level retrieval
                        </td>
                      </tr>
                      <tr className="bg-[var(--surface-card-elevated)] text-[var(--text-primary)]">
                        <td className="py-3 px-4 font-sans title-4">
                          STASIS structured approach · Structured claim
                          extraction + temporal & jurisdictional context
                        </td>
                        <td className="py-3 px-4 text-right">
                          {'{{stasis_precision}}'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {'{{stasis_recall}}'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {'{{stasis_f1}}'}
                        </td>
                        <td className="py-3 px-4 text-right text-[var(--text-secondary)]">
                          Page anchored verbatim gate
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Illustrative Annotated Benchmark Pairs Inspection Table */}
              <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="title-2 text-[var(--text-primary)]">
                    Illustrative benchmark pairs and architecture behavior (
                    <code className="font-mono">benchmark_pairs</code> sample)
                  </h2>
                  <span className="caption-3 font-mono text-[var(--text-metadata)]">
                    Illustrative demonstration subset · Instrument level
                    isolation
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse caption-2">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-card-inset)] font-mono text-[var(--text-metadata)]">
                        <th className="py-3 px-3">Pair ID</th>
                        <th className="py-3 px-3">
                          Instrument pair, versions & sections
                        </th>
                        <th className="py-3 px-3">Gold human label</th>
                        <th className="py-3 px-3">Baseline A</th>
                        <th className="py-3 px-3">Baseline B</th>
                        <th className="py-3 px-3">STASIS engine</th>
                        <th className="py-3 px-3">
                          Temporal and jurisdictional analysis note
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--text-secondary)]">
                      {benchmarkPairs.map((pair) => {
                        const verA = getDocumentVersionById(pair.docA);
                        const verB = getDocumentVersionById(pair.docB);
                        return (
                          <tr key={pair.pairId}>
                            <td className="py-3 px-3 font-mono text-[var(--text-metadata)]">
                              {pair.pairId}
                            </td>
                            <td className="py-3 px-3 font-mono">
                              <div className="text-[var(--text-primary)]">
                                {pair.docA} ({verA.version}) · {pair.sectionA}
                              </div>
                              <div className="text-[var(--text-muted)]">
                                vs {pair.docB} ({verB.version}) ·{' '}
                                {pair.sectionB}
                              </div>
                            </td>
                            <td className="py-3 px-3 font-mono text-[var(--text-primary)]">
                              {pair.goldLabel}
                            </td>
                            <td
                              className={`py-3 px-3 font-mono ${
                                pair.baselineAPred === pair.goldLabel
                                  ? 'text-[var(--text-metadata)]'
                                  : 'text-[var(--action-primary)]'
                              }`}
                            >
                              {pair.baselineAPred}
                            </td>
                            <td
                              className={`py-3 px-3 font-mono ${
                                pair.baselineBPred === pair.goldLabel
                                  ? 'text-[var(--text-metadata)]'
                                  : 'text-[var(--action-primary)]'
                              }`}
                            >
                              {pair.baselineBPred}
                            </td>
                            <td
                              className={`py-3 px-3 font-mono ${
                                pair.stasisPred === pair.goldLabel
                                  ? 'text-[var(--text-metadata)]'
                                  : 'text-[var(--action-primary)]'
                              }`}
                            >
                              {pair.stasisPred}
                            </td>
                            <td className="py-3 px-3 text-[var(--text-secondary)]">
                              {pair.notes}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* CAPABILITY 08: MULTILINGUAL & MULTIMODAL LEGAL INTELLIGENCE */}
          {activeSubTab === 'multilingual' && (
            <div className="space-y-6">
              <div className="flex flex-wrap gap-3">
                {multilingualItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedGazetteId(item.id)}
                    className={`p-4 text-left rounded-xl border active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
                      item.id === activeGazette?.id
                        ? 'bg-[var(--surface-card-elevated)] border-[var(--action-primary)] text-[var(--text-primary)]'
                        : 'bg-[var(--surface-card)] border-[var(--border-card)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <div className="caption-3 font-mono text-[var(--text-secondary)]">
                      {item.gazetteNumber} · Version v1.0 ·{' '}
                      {item.sectionReference} · Page {item.page}
                    </div>
                    <div className="title-4 mt-1 text-[var(--text-primary)]">
                      {item.layoutType} · {item.conceptAlignment}
                    </div>
                  </button>
                ))}
              </div>

              {activeGazette && (
                <div className="space-y-6">
                  {/* Gazette Metadata Bar with Full 5-Part Provenance */}
                  <div className="p-4 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-2xl flex flex-wrap items-center justify-between gap-4 caption-3 font-mono text-[var(--text-secondary)]">
                    <div>
                      <span className="text-[var(--text-muted)]">Source gazette:</span>{' '}
                      <strong className="text-[var(--text-primary)]">
                        {activeGazette.gazetteNumber} (Version v1.0, Published{' '}
                        {activeGazette.publicationDate})
                      </strong>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)]">Section & page:</span>{' '}
                      <span className="text-[var(--text-metadata)]">
                        {activeGazette.sectionReference} · Page{' '}
                        {activeGazette.page}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)]">Layout parser:</span>{' '}
                      <span className="text-[var(--text-secondary)]">
                        {activeGazette.ocrEngine}
                      </span>
                    </div>
                  </div>

                  {/* 3-Column Cross-Language Clause Comparison */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Column 1: Original Regional Script (Source of Truth) */}
                    <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3">
                      <div className="caption-3 font-mono text-[var(--text-metadata)]">
                        1. SCANNED GAZETTE OCR (
                        {activeGazette.originalLanguage.toUpperCase()} SOURCE OF
                        TRUTH)
                      </div>
                      <div className="caption-3 font-mono text-[var(--text-secondary)]">
                        {activeGazette.gazetteNumber} · Version v1.0 ·{' '}
                        {activeGazette.sectionReference} · Page{' '}
                        {activeGazette.page}
                      </div>
                      <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg body-6 text-[var(--text-primary)]">
                        &ldquo;{activeGazette.originalScriptText}&rdquo;
                      </div>
                      <div className="caption-4 font-mono text-[var(--text-secondary)]">
                        <strong>ISO 15919 transliteration:</strong>{' '}
                        {activeGazette.transliteration}
                      </div>
                    </div>

                    {/* Column 2: Translation-Aware Legal English Representation */}
                    <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3">
                      <div className="caption-3 font-mono text-[var(--action-primary)]">
                        2. TRANSLATION AWARE ENGLISH EXTRACTION
                      </div>
                      <div className="caption-3 font-mono text-[var(--text-secondary)]">
                        Aligned statutory terminology · {activeGazette.state}{' '}
                        sphere · Page {activeGazette.page}
                      </div>
                      <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg font-mono caption-2 text-[var(--text-secondary)]">
                        &ldquo;{activeGazette.englishTranslation}&rdquo;
                      </div>
                      <div className="caption-2 text-[var(--text-secondary)]">
                        Note: Official regional language Gazette text carries
                        primary statutory authority in State notifications;
                        translation is preserved alongside original script.
                      </div>
                    </div>

                    {/* Column 3: Central Counterpart Comparison */}
                    <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3">
                      <div className="caption-3 font-mono text-[var(--text-metadata)]">
                        3. CENTRAL ACT COUNTERPART COMPARISON
                      </div>
                      <div className="caption-3 font-mono text-[var(--text-secondary)]">
                        {activeGazette.centralCounterpartSection} · Version v1.0
                      </div>
                      <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg font-mono caption-2 text-[var(--text-secondary)]">
                        &ldquo;{activeGazette.centralCounterpartText}&rdquo;
                      </div>
                      <div className="pt-3 border-t border-[var(--border-subtle)] caption-2 text-[var(--text-secondary)]">
                        <strong className="text-[var(--text-primary)]">
                          Cross language concept match (
                          {activeGazette.conceptAlignment}):
                        </strong>{' '}
                        {activeGazette.comparisonNote}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
