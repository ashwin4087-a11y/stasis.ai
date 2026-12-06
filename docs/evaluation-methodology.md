# STASIS.ai — Evaluation & Benchmark Methodology

> **Status note:** This document describes the planned evaluation protocol and isolation rules. Automated benchmark runners, `benchmark_pairs`, and `model_runs` database tables are not implemented yet; the frontend Multilingual & Benchmark view renders an illustrative static preview.

## 1. The Central Experiment
Evaluate whether structured legal claim extraction plus temporal/jurisdictional context detects genuine inconsistencies more reliably than:
- **Baseline A**: Direct LLM comparison of two raw legal passages.
- **Baseline B**: Standard vector RAG retrieval followed by direct LLM classification.

## 2. Provenance & Benchmark Integrity Rules
- Benchmark ground-truth pairs live in `data/benchmark/` and the `benchmark_pairs` table, strictly isolated from model predictions (`model_runs`).
- Split development and test sets by **legal instrument** to prevent near-duplicate provision leakage.
