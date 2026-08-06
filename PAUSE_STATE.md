# PAUSE_STATE.md — AI Evaluation Work

> **Paused:** 2026-08-06  
> **Reason:** Infrastructure blocker (Gemini API quota)  
> **Branch:** `backend-cleanup-backup`

---

## ✅ Completed

### Sprint 0
- Project scaffolding and initial AI integration
- Basic email capture pipeline (`capture_v1`)
- First manual prompt iteration cycle

### Sprint 1
- Structured evaluation framework (`scripts/run_ai_evals.py`)
- Golden benchmark dataset: 56 cases across 7 categories (positive, negative, edge, relationship memory, near-miss, multi-signal)
- Deterministic evaluation (temperature=0, structured JSON output)
- Regression gate v3 (Accuracy ≥ 95%, FP Rate ≤ 2%, Trust Score ≥ 85, Latency ≤ 15s)
- Per-category accuracy breakdown
- Hallucination rate tracking (quoted_text verification)
- Cost tracking per model

### Sprint 1.1 — Infrastructure
- **Shared prompt builder** (`backend/ai/prompt_builder.py`): single source of truth for production and evaluation prompt construction — eliminates eval/production drift
- **Production/evaluation parity**: both production code and eval runner import from the same `build_extraction_prompt()` function
- **Balanced benchmark dataset**: 56 cases across balanced categories (tests/data/*.json)
- **LLM cache** (`results/.llm_cache.json`): SHA-256-keyed cache by model + prompt version + case ID + exact prompt hash — avoids redundant API calls during iterative development
- **Resumable evaluation runner**: incremental JSONL output (`results/resume_*.jsonl`) — survives quota exhaustion, network failures, and partial runs
- **capture_v3 hypothesis** (`tests/v3_failure_hypothesis.md`): documented "Fallback to Memory" bias hypothesis based on partial (22/56) benchmark observation — **unverified, awaiting full benchmark**

---

## 🚫 Current Blocker

**Gemini 2.5 Flash free-tier quota**: 20 requests/day on the current API key.

The full 56-case benchmark requires ~56 API calls (plus retries). At 20 RPD, this would take 3+ days of serial execution with no retry budget. The LLM cache and resumable runner mitigate this partially, but a full clean run (e.g., after a prompt change) is not feasible.

**Full benchmark cannot complete until a billed API key is configured.**

---

## ▶️ Immediate Next Steps (After Resuming)

1. **Configure billed Gemini API key** in `.env` (`GEMINI_API_KEY=...`)
2. **Run the complete 56-case benchmark**:
   ```bash
   cd scripts && python run_ai_evals.py v3 --no-cache
   ```
3. **Build the Failure Dashboard** from the full result dataset
4. **Validate whether "Fallback to Memory" remains the dominant failure mode** (see `tests/v3_failure_hypothesis.md`)
5. **Only then** decide whether `capture_v3.1` prompt changes are justified
6. After a trustworthy benchmark, continue with **Batch 2** prompt work

---

## ⚠️ Important Rule When Resuming

> **Do not optimize prompts based on partial benchmark results.**
>
> Any prompt change must be justified by the **complete benchmark**, not a subset affected by infrastructure limits. Until the full 56-case run completes cleanly, treat existing partial results as **informative but not authoritative**.

---

## Key File Inventory

| File | Purpose |
|------|---------|
| `scripts/run_ai_evals.py` | Evaluation runner (v3) — shared prompt builder, LLM cache, resumable |
| `backend/ai/prompt_builder.py` | Shared prompt construction (production + eval parity) |
| `backend/ai/prompts/capture_v3.json` | Current prompt template (v3 — Rule of Absolute Restraint) |
| `tests/data/*.json` | Golden benchmark dataset (56 cases, 7 categories) |
| `tests/v3_failure_hypothesis.md` | "Fallback to Memory" hypothesis (unverified) |
| `results/.llm_cache.json` | LLM response cache (gitignored) |
| `results/resume_*.jsonl` | Resumable run state (gitignored) |
| `.gitignore` | Ignores results/, .llm_cache.json, benchmark_*.md reports |
