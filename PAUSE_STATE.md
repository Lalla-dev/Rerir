# PAUSE_STATE.md — AI Evaluation Work

> **Paused:** 2026-09-08  
> **Reason:** Awaiting daily quota reset to evaluate final 13 benchmark cases (43/56 completed)  
> **Branch:** `backend-cleanup-backup`  
> **Model:** `gemini-2.5-flash`  
> **Active Key/Project:** `airon-gym-tracker-af495`  

---

## 📊 Current Progress: 43 / 56 Cases Completed

The `capture_v3` benchmark suite has been systematically executed in supervised batches adhering to the 20 Requests Per Day (RPD) free-tier quota:

| Batch | Cases | Date | Source / Log | Status |
| :--- | :---: | :---: | :--- | :---: |
| **Historical Preserved** | 22 | 2026-09-06 | `gemini-2.5-flash_v3_20260906_235414.json` | 22/22 verified, cached |
| **Supervised Run 1** | 9 | 2026-09-07 | `task-284.log` (`F1_personal_fact_06` → `F3_preference_02`) | 9/9 fresh API successes |
| **Supervised Run 2** | 12 | 2026-09-08 | `task-309.log` (`F3_preference_03` → `C3_followup_03`) | 12/12 fresh API successes |
| **Total Completed** | **43** | — | `results/resume_gemini-2.5-flash_v3.jsonl` | **43/56 (0 infra failures)** |

### Partial Evaluation Metrics (43 / 56 Cases)

> [!NOTE]
> These metrics represent an interim 43-case snapshot. Full authoritative metrics will be computed once all 56 cases finish.

- **Overall Accuracy**: **88.4%** (38 passed / 43 evaluated)
- **Founder Trust Score**: **97.2 / 100**
- **False Positive Rate**: **0.0%** (0 critical false positives out of 14 true negatives)
- **Hallucination Rate**: **25.9%** (14 unverified quotes across proposals with quotes)
- **Cache Hits**: 22 / 43 (51.2%)
- **Fresh API Calls**: 21 (9 yesterday, 12 today)
- **Average Fresh Latency**: **9.89s** (excluding cache hits)
- **Total API Cost**: **$0.0062**

### Five Verified Semantic Failures (Out of 43 Evaluated)

1. `D3_missing_info_01` (Negative test): Extracted `create_memory` & `log_interaction` when none expected.
2. `D7_near_miss_01_interest_only` (Near-miss negative): Extracted proposals on interest-only signal.
3. `F2_milestone_06` (Relationship memory): Extracted empty proposals (missed milestone memory).
4. `C1_deal_creation_02` (Deal creation): Extracted contact, interaction, buying signal, and followup, but omitted `create_deal`.
5. `C1_deal_creation_03` (Deal creation): Extracted `update_deal` for a closed deal note rather than `create_deal`.

---

## 🚫 Quota Status & Blocker

- **Rate Limits**: `gemini-2.5-flash` on `airon-gym-tracker-af495` is subject to **20 RPD**, 5 RPM, and 250K TPM.
- **Used Today**: 12 completed calls (+ 1 in-flight attempt when server restarted).
- **Remaining Today**: ~7–8 requests.
- **Why Paused**: 13 cases remain. Running all 13 today would exceed the daily 20 RPD cap and trigger quota exhaustion mid-run. Execution is paused to allow the quota to reset, enabling all 13 remaining cases to complete in a single clean run.

---

## 📋 Remaining 13 Cases (In Execution Order)

1. `C4_risk_detection_01` (`C4_risk_detection`)
2. `C4_risk_detection_02` (`C4_risk_detection`)
3. `C5_buying_signal_01` (`C5_buying_signal`)
4. `C5_buying_signal_02` (`C5_buying_signal`)
5. `C6_competitor_mention_01` (`C6_competitor_mention`)
6. `C6_competitor_mention_02` (`C6_competitor_mention`)
7. `A1_clean_email_01` (`A1_clean_email`)
8. `A5_manual_note_01` (`A5_manual_note`)
9. `E2_mixed_intent_01` (`E2_mixed_intent`)
10. `test_gmail_intro_01` (`C1_deal_creation`)
11. `test_meeting_followup_01` (`C3_followup`)
12. `test_duplicate_contact_01` (`B3_duplicate_fuzzy`)
13. `test_deal_risk_01` (`C4_risk_detection`)

---

## ▶️ Immediate Next Steps (Upon Quota Reset)

1. **Verify Quota Reset**: Confirm the 20 RPD daily quota has refreshed.
2. **Execute Remaining 13 Cases**:
   ```bash
   python scripts/run_ai_evals.py v3
   ```
   The runner will automatically detect the 43 completed cases in `results/resume_gemini-2.5-flash_v3.jsonl` and evaluate only the 13 remaining cases.
3. **Compile Complete 56/56 Benchmark Report**:
   - Generate official metrics across all 56 cases.
   - Verify regression gates (Accuracy ≥ 95%, FP Rate ≤ 2%, Trust Score ≥ 85).
4. **Validate Failure Hypothesis**:
   - Test whether "Fallback to Memory" is the primary failure mode on the complete dataset (see `tests/v3_failure_hypothesis.md`).
   - Only consider prompt adjustments (`capture_v3.1`) after full benchmark analysis.

---

## ⚠️ Core Rule

> **Do not optimize prompts based on partial benchmark results.**
>
> Any prompt adjustment must be justified by the **complete 56-case benchmark**. Until all 56 cases finish, existing partial results remain informative but not authoritative.

---

## Key File Inventory

| File | Purpose |
| :--- | :--- |
| `scripts/run_ai_evals.py` | Evaluation runner (v3) — shared prompt builder, LLM cache, resumable |
| `backend/ai/prompt_builder.py` | Shared prompt construction (production + eval parity) |
| `backend/ai/prompts/capture_v3.json` | Current prompt template (v3 — Rule of Absolute Restraint) |
| `tests/data/*.json` | Golden benchmark dataset (56 cases across 4 files) |
| `tests/v3_failure_hypothesis.md` | "Fallback to Memory" hypothesis document |
| `results/.llm_cache.json` | LLM response cache (gitignored, 43 entries) |
| `results/resume_gemini-2.5-flash_v3.jsonl` | Resumable run state (gitignored, 43 entries) |
| `.gitignore` | Ignores `results/`, `.llm_cache.json`, `benchmark_*.md` reports |
