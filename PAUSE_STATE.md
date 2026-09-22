# PAUSE_STATE.md — AI Evaluation Work (Experiment B)

> **Paused:** 2026-09-22  
> **Reason:** Awaiting daily quota reset to evaluate final 24 benchmark cases of Experiment B (40/64 completed)  
> **Branch:** `backend-cleanup-backup`  
> **Model:** `gemini-2.5-flash` (`temperature=0`)  
> **Prompt:** `capture_v3.1_resilient` (v3.1.0 — `backend/ai/prompts/capture_v3.1.json`)  
> **Dataset:** v3.1 Golden Benchmark (`tests/data/v3.1/v3.1_dataset.json` — 64 cases)  
> **Active Key/Project:** `airon-gym-tracker-af495`  
> **Resume File:** `results/resume_gemini-2.5-flash_v3.1.jsonl`

---

## 📊 Current Progress: 40 / 64 Cases Completed

The `capture_v3.1` benchmark suite is being systematically executed in supervised batches adhering strictly to the 20 Requests Per Day (RPD) free-tier quota:

| Batch | Cases | Date | Source / Scope | Status |
| :--- | :---: | :---: | :--- | :---: |
| **Batch 1** | 20 | 2026-09-14 | `task-134.log` (`D1_noise_newsletter_01` → `F1_personal_fact_03`) | 20/20 fresh API successes |
| **Batch 2** | 20 | 2026-09-22 | `task-171.log` (`F1_personal_fact_04` → `C2_deal_update_02`) | 20/20 fresh API successes |
| **Total Completed** | **40** | — | `results/resume_gemini-2.5-flash_v3.1.jsonl` | **40/64 (0 infra failures)** |

### Interim Status (40 / 64 Cases)

> [!NOTE]
> Per evaluation protocol, these metrics represent an interim snapshot. Authoritative benchmark scores will be compiled only after all 64 cases finish.

- **Evaluated Cases Passed:** **33 / 40** (82.5%)
- **Raw Observations / Failures:** 7 observed failures (3 from Batch 1, 4 from Batch 2)
  - `D7_near_miss_01_interest_only`
  - `D7_near_miss_01_commitment`
  - `F1_personal_fact_03`
  - `F2_milestone_06`
  - `C1_deal_creation_01`
  - `C2_deal_update_01`
  - `C2_deal_update_02`
- **Quota / Rate-Limit Errors Recorded:** 0
- **Cache Entries:** All 40 responses persisted to `results/.llm_cache.json`

---

## 🚫 Quota Status & Blocker

- **Rate Limits:** `gemini-2.5-flash` on `airon-gym-tracker-af495` is subject to **20 RPD**, 15 RPM, and 250K TPM.
- **Used Today:** 20 completed requests (daily ceiling reached).
- **Remaining Today:** 0 requests.
- **Why Paused:** 24 cases remain. Execution is paused cleanly at the quota boundary so that the run can resume seamlessly upon quota reset without incurring infrastructure failures.

---

## 📋 Remaining 24 Cases (In Execution Order)

1. `C3_followup_01` (`C3_followup`)
2. `C3_followup_02` (`C3_followup`)
3. `C3_followup_03` (`C3_followup`)
4. `C4_risk_detection_01` (`C4_risk_detection`)
5. `C4_risk_detection_02` (`C4_risk_detection`)
6. `C5_buying_signal_01` (`C5_buying_signal`)
7. `C5_buying_signal_02` (`C5_buying_signal`)
8. `C6_competitor_mention_01` (`C6_competitor_mention`)
9. `C6_competitor_mention_02` (`C6_competitor_mention`)
10. `A1_clean_email_01` (`A1_clean_email`)
11. `A5_manual_note_01` (`A5_manual_note`)
12. `E2_mixed_intent_01` (`E2_mixed_intent`)
13. `test_gmail_intro_01` (`C1_deal_creation`)
14. `test_meeting_followup_01` (`C3_followup`)
15. `test_duplicate_contact_01` (`B3_duplicate_fuzzy`)
16. `test_deal_risk_01` (`C4_risk_detection`)
17. `C1_explicit_budget_01` (`C1_deal_creation`)
18. `C1_scoped_pilot_01` (`C1_deal_creation`)
19. `D3_sparse_fragment_01` (`D3_missing_info`)
20. `D3_sparse_with_contact_01` (`D3_missing_info`)
21. `F2_milestone_in_pleasantry_01` (`F2_milestone`)
22. `F2_milestone_promotion_01` (`F2_milestone`)
23. `C6_passive_competitor_01` (`C6_competitor_mention`)
24. `C4_competitive_threat_01` (`C4_risk_detection`)

---

## ▶️ Immediate Next Steps (Upon Quota Reset)

1. **Verify Quota Reset**: Confirm the 20 RPD daily quota has refreshed.
2. **Execute Next Batch**:
   Resume from case 41 (`C3_followup_01`) using the existing resumable runner:
   ```bash
   python scripts/run_ai_evals.py v3.1
   ```
3. **Compile Authoritative Report**: Once all 64 cases finish, compute official 3-Tier Scorer metrics, regression gates, and final comparison against frozen v3.0 (83.9%) and Experiment A (87.5%).
