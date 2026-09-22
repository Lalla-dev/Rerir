# Rerir

> **AI-powered Relationship Intelligence CRM that transforms meetings, conversations, and customer interactions into actionable business intelligence.**

---

## 🚀 Right-Now Status & Benchmark Update (Experiment B)

> **Current Status:** Paused at quota boundary — **40 / 64 Cases Evaluated** (62.5% Complete)  
> **Date:** September 2026  
> **Active Model:** `gemini-2.5-flash` (`temperature=0`, structured JSON output)  
> **Prompt:** `capture_v3.1_resilient` (v3.1.0 — `backend/ai/prompts/capture_v3.1.json`)  
> **Dataset:** 64-case golden benchmark (`tests/data/v3.1/v3.1_dataset.json`)  
> **Active Branch:** `backend-cleanup-backup`  
> **Resume File:** `results/resume_gemini-2.5-flash_v3.1.jsonl`

### Experiment B Progress Overview

The AI Capture Engine is undergoing systematic multi-day evaluation adhering strictly to the free-tier quota (20 Requests Per Day) with zero-cost cache persistence:

| Milestone / Batch | Evaluated | Status | Pass Rate | Key Observations |
| :--- | :---: | :---: | :---: | :--- |
| **Batch 1 (Cases 1–20)** | 20 / 20 | Verified & Cached | 17 / 20 (85.0%) | Resolved `D3_missing_info_01` (zero hallucinated actions); 3 raw contact merge observations. |
| **Batch 2 (Cases 21–40)** | 20 / 20 | Verified & Cached | 16 / 20 (80.0%) | 4 raw observations of unexpected `merge_contact` emissions. |
| **Cumulative Progress** | **40 / 64** | **In Progress** | **33 / 40 (82.5%)** | **24 cases remaining** (Next: `C3_followup_01`). Zero infrastructure failures recorded into benchmark. |

### Comparative Benchmark Progression

- **Frozen v3.0 Baseline (56 cases):** **83.9%** (47 / 56 passed)
- **Experiment A (v3.0 Prompt on 64-case v3.1 Dataset):** **87.5%** (56 / 64 passed, 8 failures)
- **Experiment B (Refined v3.1 Prompt on 64-case v3.1 Dataset):** In progress (40 / 64 completed, awaiting final 24 cases before authoritative scoring)

---

## 🏛️ System Architecture

Rerir operates entirely through an autonomous **Capture Engine**:

```
[ Gmail / Slack / Calendar ]
            │
            ▼
   Ingestion Adapters
            │ (CaptureRequest)
            ▼
    Capture Engine ───► Google Gemini (Structured JSON Schema)
            │
            ▼ (CaptureProposals)
    Proposal System
      ├── Low-Risk  ───► Auto-committed by background workers
      └── High-Risk ───► Pending human review in modal
            │
            ▼
   Event Bus & Dispatcher
      ├── Primary Datastore (Supabase / PostgreSQL)
      ├── Background Jobs Queue
      └── Relationship Memory & Health Index (Qdrant Vector DB)
```

1. **Ingestion Layer (`backend/adapters/`):** Translates third-party payloads (Google Calendar, Gmail, Slack) into a canonical `CaptureRequest`.
2. **Capture Engine (`backend/api/v2/capture.py`):** Drives structured AI extraction with strict restraint rules to eliminate ghost contacts and hallucinated deals.
3. **Proposal Engine:** Generates typed, immutable mutations (`create_contact`, `create_deal`, `update_deal`, `create_followup`, `log_interaction`, `create_memory`).
4. **Relationship Intelligence:** Indexes unstructured context into Qdrant for semantic recall, relationship scoring, and automated follow-up tracking.

---

## 🛠️ Technology Stack

- **Backend:** FastAPI, Python 3.14, `google-generativeai` / `google-genai`, Pydantic
- **Datastores:** Supabase (PostgreSQL), Qdrant Vector Engine
- **Frontend:** React 18, Vite, TypeScript, TailwindCSS / Design System
- **Testing & Evals:** Pytest, Hypothesis, Resumable AI Benchmark Suite with 3-Tier Scorer Contract

---

## 📋 Next Milestone

Execution will resume from **Case 41 (`C3_followup_01`)** upon daily quota reset, completing the remaining 24 cases to yield the authoritative 64/64 Experiment B benchmark report.
