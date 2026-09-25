# PAUSE_STATE.md — AI Evaluation Work (Candidate v3.2 Full Benchmark)

> **Paused:** 2026-09-25  
> **Reason:** Awaiting daily project quota reset (20 Requests Per Day) to evaluate remaining 47 cases of Candidate v3.2 (17/64 completed)  
> **Branch:** `backend-cleanup-backup`  
> **Model:** `gemini-2.5-flash` (`temperature=0`)  
> **Prompt:** `capture_v3.2_resilient` (v3.2.0 — `backend/ai/prompts/capture_v3.2.json`)  
> **Dataset:** v3.1 Golden Benchmark (`tests/data/v3.1/v3.1_dataset.json` — 64 cases)  
> **Active Key/Project:** `airon-gym-tracker-af495`  
> **Resume File:** `results/resume_gemini-2.5-flash_v3.2.jsonl` (17 verified successful entries)

---

## 📊 Current Progress: 17 / 64 Cases Completed

The Candidate `v3.2` benchmark suite incorporates the surgical Rule 7 fix (routine messages from already-known contacts must NOT emit `merge_contact`). The run is tracked via `results/resume_gemini-2.5-flash_v3.2.jsonl`:

| Batch | Cases | Date | Source / Scope | Status |
| :--- | :---: | :---: | :--- | :---: |
| **Batch 1 (Targeted)** | 14 | 2026-09-24 | Live 14-case regression suite across categories | 11/14 passed (78.6%), 0 false merges |
| **Batch 2 (Full Run)** | 3 | 2026-09-25 | `F3_preference_05`, `C1_deal_creation_02`, `C3_followup_03` | 3/3 fresh API successes |
| **Total Completed** | **17** | — | `results/resume_gemini-2.5-flash_v3.2.jsonl` | **17/64 (0 corruption, 17/17 verified)** |

### Verified Resume File State

- **Total Entries:** 17 lines, 17 unique case IDs.
- **SHA-256:** `2dcc513e81d553d4cdebd1e3966a6ad8776a3f2e8a4e7ac88acd7d17a9db20f9`.
- **Targeted Run Parity:** The initial 14 targeted cases match `results/targeted_v3.2_resume.jsonl` with 100% byte-for-byte semantic equality.
- **Remaining Cases:** 47 cases remaining in `v3.1_dataset.json`.

---

## 🚫 Quota Status & Blocker

- **Rate Limits:** `gemini-2.5-flash` on `airon-gym-tracker-af495` is subject to **20 RPD**, 15 RPM, and 250K TPM.
- **Used Today:** Daily free-tier ceiling reached (429 ResourceExhausted).
- **Remaining Today:** 0 requests.
- **Why Paused:** The full benchmark runner was cleanly halted and all 17 valid results preserved so that the remaining 47 cases can resume without wasting quota on re-generation.

---

## ▶️ Immediate Next Steps (Upon Quota Reset)

1. **Verify Quota Reset**: Confirm the 20 RPD daily quota has refreshed.
2. **Resume Full 64-Case Run**:
   Resume the runner script (which automatically skips all 17 completed cases):
   ```bash
   python scripts/run_ai_evals.py v3.2
   ```
3. **Compile Authoritative v3.2 Benchmark Report**:
   Compute official 3-Tier Scorer metrics, confirm elimination of the 15 false contact merges from Experiment B, and compare v3.2 against Experiment A (87.5%) and Experiment B (75.0%).

