# PAUSE_STATE.md — AI Evaluation Work (Experiment B)

> **Paused:** 2026-09-23  
> **Reason:** Awaiting daily quota reset to evaluate final 4 benchmark cases of Experiment B (60/64 completed)  
> **Branch:** `backend-cleanup-backup`  
> **Model:** `gemini-2.5-flash` (`temperature=0`)  
> **Prompt:** `capture_v3.1_resilient` (v3.1.0 — `backend/ai/prompts/capture_v3.1.json`)  
> **Dataset:** v3.1 Golden Benchmark (`tests/data/v3.1/v3.1_dataset.json` — 64 cases)  
> **Active Key/Project:** `airon-gym-tracker-af495`  
> **Resume File:** `results/resume_gemini-2.5-flash_v3.1.jsonl`

---

## 📊 Current Progress: 60 / 64 Cases Completed

The `capture_v3.1` benchmark suite is being systematically executed in supervised batches adhering strictly to the 20 Requests Per Day (RPD) free-tier quota:

| Batch | Cases | Date | Source / Scope | Status |
| :--- | :---: | :---: | :--- | :---: |
| **Batch 1** | 20 | 2026-09-14 | `task-134.log` (`D1_noise_newsletter_01` → `F1_personal_fact_03`) | 20/20 fresh API successes |
| **Batch 2** | 20 | 2026-09-22 | `task-171.log` (`F1_personal_fact_04` → `C2_deal_update_02`) | 20/20 fresh API successes |
| **Batch 3** | 20 | 2026-09-23 | `task-226.log` (`C3_followup_01` → `D3_sparse_with_contact_01`) | 20/20 fresh API successes |
| **Total Completed** | **60** | — | `results/resume_gemini-2.5-flash_v3.1.jsonl` | **60/64 (0 infra failures)** |

### Interim Status (60 / 64 Cases)

> [!NOTE]
> Per evaluation protocol, these metrics represent an interim snapshot. Authoritative benchmark scores will be compiled only after all 64 cases finish.

- **Evaluated Cases Passed:** **45 / 60** (75.0%)
- **Raw Observations / Failures:** 15 observed failures (3 from Batch 1, 4 from Batch 2, 8 from Batch 3)
  - `D7_near_miss_01_interest_only`
  - `D7_near_miss_01_commitment`
  - `F1_personal_fact_03`
  - `F2_milestone_06`
  - `C1_deal_creation_01`
  - `C2_deal_update_01`
  - `C2_deal_update_02`
  - `C3_followup_01`
  - `C3_followup_03`
  - `C4_risk_detection_01`
  - `C5_buying_signal_01`
  - `C5_buying_signal_02`
  - `C6_competitor_mention_02`
  - `E2_mixed_intent_01`
  - `D3_sparse_with_contact_01`
- **Quota / Rate-Limit Errors Recorded:** 0
- **Cache Entries:** All 60 responses persisted to `results/.llm_cache.json` (160 total entries in cache)

---

## 🚫 Quota Status & Blocker

- **Rate Limits:** `gemini-2.5-flash` on `airon-gym-tracker-af495` is subject to **20 RPD**, 15 RPM, and 250K TPM.
- **Used Today:** 20 completed requests (daily ceiling reached).
- **Remaining Today:** 0 requests.
- **Why Paused:** Only 4 cases remain. Execution is paused cleanly at the quota boundary so that the final 4 cases can run cleanly on the next quota day without risking quota exhaustion.

---

## 📋 Final 4 Remaining Cases (In Execution Order)

1. `F2_milestone_in_pleasantry_01` (`F2_milestone`)
2. `F2_milestone_promotion_01` (`F2_milestone`)
3. `C6_passive_competitor_01` (`C6_competitor_mention`)
4. `C4_competitive_threat_01` (`C4_risk_detection`)

---

## ▶️ Immediate Next Steps (Upon Quota Reset)

1. **Verify Quota Reset**: Confirm the 20 RPD daily quota has refreshed.
2. **Execute Final 4 Cases**:
   Resume from case 61 (`F2_milestone_in_pleasantry_01`) using the existing resumable runner:
   ```bash
   python scripts/run_ai_evals.py v3.1
   ```
3. **Compile Authoritative Benchmark Report**:
   Compute official 3-Tier Scorer metrics, regression gates (Accuracy $\ge$ 95%, FP Rate $\le$ 2%, Trust Score $\ge$ 85, Latency $\le$ 15s), and final comparative analysis against frozen v3.0 (83.9%) and Experiment A (87.5%).
