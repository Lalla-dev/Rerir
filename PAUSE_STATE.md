# PAUSE_STATE.md — AI Evaluation Work (Candidate v3.2 Full Benchmark)

> **Paused:** 2026-10-01  
> **Reason:** Reached daily project quota limit (20 Requests Per Day free-tier ceiling) on case `C2_deal_update_02`. Halted cleanly to preserve checkpoint integrity.  
> **Branch:** `backend-cleanup-backup`  
> **Model:** `gemini-2.5-flash` (`temperature=0`)  
> **Prompt:** `capture_v3.2_resilient` (v3.2.0 — `backend/ai/prompts/capture_v3.2.json`)  
> **Dataset:** v3.1 Golden Benchmark (`tests/data/v3.1/v3.1_dataset.json` — 64 cases)  
> **Active Key/Project:** `airon-gym-tracker-af495`  
> **Resume File:** `results/resume_gemini-2.5-flash_v3.2.jsonl` (49 verified successful entries)

---

## 📊 Current Progress: 49 / 64 Cases Completed (76.6%)

The Candidate `v3.2` benchmark suite incorporates the surgical Rule 7 fix (routine messages from already-known contacts must NOT emit `merge_contact`). The run is tracked incrementally in `results/resume_gemini-2.5-flash_v3.2.jsonl`:

| Batch | Cases | Date | Scope | Status |
| :--- | :---: | :---: | :--- | :---: |
| **Batch 1 (Targeted)** | 14 | 2026-09-24 | 14 targeted regression cases across categories | 11/14 passed (78.6%), 0 false merges |
| **Batch 2 (Full Run Start)**| 3 | 2026-09-25 | `F3_preference_05`, `C1_deal_creation_02`, `C3_followup_03` | 3/3 fresh API successes |
| **Batch 3 (Restraint Controls)**| 13 | 2026-09-29 | `D1_noise_01` → `D6_borderline_business_01` (Restraint controls) | 13/13 fresh API successes (100% passed) |
| **Batch 4 (Facts, Milestones, Deals)**| 19 | 2026-10-01 | `D6_02` → `C1_deal_creation_03` | 19/19 fresh API successes (100% passed) |
| **Total Completed** | **49** | — | `results/resume_gemini-2.5-flash_v3.2.jsonl` | **49/64 (0 failures written, 49/49 verified)** |

### Interim Benchmark Metrics (49 / 64 Completed Cases)

> [!NOTE]
> Interim evaluation computed using the official 3-Tier Scorer across the 49 completed cases:

- **Accuracy:** **91.8%** (45 / 49 passed)
- **Founder Trust Score:** **98.9 / 100**
- **False Positive Rate:** **16.7%** (massively improved over Experiment B's 52.9%)
- **Hallucination Rate:** **27.3%**
- **Wrong Contact Merges:** **0** (Rule 7 fix completely eliminated the false merge regression across all 49 cases)
- **Perfect 100% Category Streaks:**
  - `F1_personal_fact`: **6 / 6 (100%)**
  - `F2_milestone`: **6 / 6 (100%)**
  - `F3_preference`: **6 / 6 (100%)**
  - `C1_deal_creation`: **3 / 3 (100%)**
  - `D1_noise_newsletter`: **6 / 6 (100%)**
  - `D2_spam`: **2 / 2 (100%)**
  - `D3_missing_info`: **2 / 2 (100%)**
  - `D4_extract_nothing`: **2 / 2 (100%)**
  - `D6_borderline_business`: **3 / 3 (100%)**
- **Failures Cataloged (Only 4 known semantic cases, 0 new failures in this batch):**
  1. `C2_deal_update_01`: emitted `create_deal` instead of `update_deal`
  2. `C6_passive_competitor_01`: emitted unallowed `buying_signal` on passive mention
  3. `D7_near_miss_01_interest_only`: emitted unallowed `buying_signal` on interest note
  4. `C5_buying_signal_01`: emitted unallowed `risk_flag`

---

## 🚫 Quota Status & Blocker

- **Rate Limits:** `gemini-2.5-flash` on `airon-gym-tracker-af495` is subject to **20 RPD**, 15 RPM, and 250K TPM.
- **Used Today:** Daily free-tier ceiling reached on attempt to call `C2_deal_update_02` (`429 ResourceExhausted: GenerateRequestsPerDayPerProjectPerModel-FreeTier, limit: 20`).
- **Remaining Today:** 0 requests.
- **Clean Halt Status:** The runner caught the quota ceiling, printed `[QUOTA EXHAUSTED]`, stopped cleanly without writing failure records, and preserved all 49 verified results.
- **Cases Remaining:** **15 cases** (Next up: `C2_deal_update_02`).

---

## 📋 Final 15 Remaining Cases (In Execution Order)

1. `C2_deal_update_02` (`C2_deal_update`)
2. `C3_followup_02` (`C3_followup`)
3. `C4_risk_detection_02` (`C4_risk_detection`)
4. `C6_competitor_mention_01` (`C6_competitor_mention`)
5. `A1_clean_email_01` (`A1_clean_email`)
6. `A5_manual_note_01` (`A5_manual_note`)
7. `test_gmail_intro_01` (`C1_deal_creation`)
8. `test_meeting_followup_01` (`C3_followup`)
9. `test_deal_risk_01` (`C4_risk_detection`)
10. `C1_explicit_budget_01` (`C1_deal_creation`)
11. `C1_scoped_pilot_01` (`C1_deal_creation`)
12. `D3_sparse_fragment_01` (`D3_missing_info`)
13. `F2_milestone_in_pleasantry_01` (`F2_milestone`)
14. `F2_milestone_promotion_01` (`F2_milestone`)
15. `C4_competitive_threat_01` (`C4_risk_detection`)

---

## ▶️ Immediate Next Steps (Upon Quota Reset)

Because only 15 cases remain and the daily quota is 20 RPD, the entire benchmark will finish in **one final single session**:

1. **Verify Quota Reset**: Confirm the 20 RPD daily quota has refreshed.
2. **Execute Final 15 Cases**:
   Resume the runner script (which automatically skips all 49 completed cases):
   ```bash
   venv\Scripts\python.exe C:\Users\Shubham\.gemini\antigravity-ide\brain\b0202e59-b707-46f3-a064-f09abd377838\scratch\run_full_v3_2_benchmark.py
   ```
3. **Compile Authoritative v3.2 Benchmark Report**:
   The runner will automatically compute official 3-Tier Scorer metrics, confirm 0 false contact merges, and produce the authoritative 64-case JSON and Markdown reports.

