# Rerir

<div align="center">

**AI-First Relationship Intelligence & CRM Engine**

*Transforming unstructured conversations, emails, and meetings into actionable business intelligence.*

[![Python](https://img.shields.io/badge/Python-3.14-blue.svg)](https://python.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.136-009688.svg)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-19-61DAFB.svg)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-8.0-646CFF.svg)](https://vitejs.dev)
[![Gemini](https://img.shields.io/badge/AI-Gemini%202.5%20Flash-8E75C4.svg)](https://ai.google.dev)
[![Supabase](https://img.shields.io/badge/Database-Supabase%20Postgres-3ECF8E.svg)](https://supabase.com)
[![Qdrant](https://img.shields.io/badge/Vector%20DB-Qdrant-DC2626.svg)](https://qdrant.tech)

</div>

---

## 💡 About Rerir

Traditional CRMs suffer from the **data entry tax**: founders and sales leaders spend countless hours manually typing notes, updating stages, and remembering relationship milestones. 

**Rerir** is designed from the ground up to eliminate manual CRM entry entirely. By connecting directly to communication channels (Gmail, Google Meet, Slack, manual transcripts), Rerir's **Capture Engine** autonomously extracts entities, detects commercial intent, classifies relationship milestones, and structures proposals for review.

### Core Principles

- **Zero Manual Data Entry:** Capture CRM changes straight from natural conversations, meeting notes, and emails.
- **Rule of Absolute Restraint:** The AI engine will never hallucinate contacts, fabricate follow-ups, or assume commercial intent from vague pleasantries.
- **Human-in-the-Loop Safety:** Low-risk additive actions (e.g. logging a meeting note) can auto-commit, while high-risk mutations (deal stage updates, contact merges) wait for single-click human approval.
- **Persistent Relationship Memory:** Vector-embedded relationship context ensures that historical preferences, personal facts, and past commitments are instantly recallable.

---

## 🏛️ System Architecture

Rerir operates through an event-driven, decoupled pipeline:

```
┌─────────────────────────────────────────────────────────────┐
│                      Ingestion Sources                      │
│      Google Meet Ext  │  Gmail Adapter  │  Slack / CSV      │
└──────────────────────────────┬──────────────────────────────┘
                               │ Canonical CaptureRequest
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                   Rerir AI Capture Engine                   │
│          (Google Gemini 2.5 Flash + Strict Schema)          │
│                                                             │
│  - No Ghost Contacts Rule        - Commercial Disambiguation│
│  - Relationship Precedence       - Attribution Verification │
└──────────────────────────────┬──────────────────────────────┘
                               │ Typed CaptureProposals
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                 Proposal Tiering & Safety                   │
│      ├── Low-Risk (Additive)   ──► Auto-committed           │
│      └── High-Risk (Mutations) ──► Proposal Review Modal    │
└──────────────────────────────┬──────────────────────────────┘
                               │ Confirmed Mutations
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                    Event Bus & Datastores                   │
│  ├── Supabase PostgreSQL : Contacts, Deals, Followups       │
│  ├── Qdrant Vector Engine: Semantic Relationship Memory     │
│  └── Async Queue         : Background Worker Jobs           │
└─────────────────────────────────────────────────────────────┘
```

### Key Subsystems

1. **Ingestion Adapters (`backend/adapters/`):** Thin protocol translators that ingest vendor-specific payloads (Google Calendar, Gmail, Slack, CSV) and emit unified, normalized `CaptureRequest`s without business logic.
2. **Capture Engine (`backend/api/v2/capture.py`):** The core intelligence engine. Dispatches contextual extraction prompts against Google Gemini using a strict JSON Schema, enforcing strict restraint rules to eliminate phantom contacts and unwarranted deal creations.
3. **Proposal Review System:** Converts raw AI output into strongly-typed `CaptureProposal` mutations (`create_contact`, `create_deal`, `update_deal`, `create_followup`, `log_interaction`, `create_memory`, `merge_contact`).
4. **Relationship Memory (`backend/repositories/`):** Embeds interaction summaries and relationship milestones into Qdrant vectors to power AI context injection, automatic deduplication, and relationship health metrics.
5. **Background Queue (`backend/repositories/background_jobs.py`):** PostgreSQL-backed asynchronous worker queue that offloads batch processing and long-running sync tasks to prevent HTTP blocking.

---

## 🛠️ Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend Framework** | [FastAPI](https://fastapi.tiangolo.com) (Python 3.14), [Uvicorn](https://www.uvicorn.org), [Pydantic v2](https://docs.pydantic.dev) |
| **AI & LLM Services** | [Google Gemini 2.5 Flash](https://ai.google.dev) (`temperature=0`), `google-generativeai`, `google-genai` |
| **Datastores** | [Supabase](https://supabase.com) (PostgreSQL), [Qdrant](https://qdrant.tech) (Vector Store), Redis |
| **Frontend App** | [React 19](https://react.dev), [Vite 8](https://vitejs.dev), [TypeScript](https://www.typescriptlang.org), [TailwindCSS v4](https://tailwindcss.com) |
| **UI Components** | [Lucide React](https://lucide.dev), [Motion](https://motion.dev) (Framer Motion), [AG Grid Community](https://www.ag-grid.com) |
| **State & Data** | [TanStack React Query v5](https://tanstack.com/query), [Papaparse](https://www.papaparse.com) |
| **Observability** | [Sentry](https://sentry.io), [PostHog](https://posthog.com) |
| **Evaluation Suite** | [Pytest](https://pytest.org), [Hypothesis](https://hypothesis.works), Resumable Benchmark Runner |

---

## 📂 Repository Structure

```
ai-workspace/
├── backend/
│   ├── adapters/               # Integration adapters (Gmail, Meet, Slack)
│   ├── ai/
│   │   ├── prompt_builder.py   # Shared prompt construction (eval/prod parity)
│   │   └── prompts/            # Auditable prompt versions (v1, v2, v3, v3.1, v3.2)
│   ├── api/v2/                 # FastAPI routes (capture, contacts, deals, memory)
│   ├── database/               # Supabase connection & SQL migrations
│   └── repositories/           # Data access layers & background job workers
├── frontend/
│   ├── src/
│   │   ├── components/         # Workspace, Timeline, Context Drawer, Modals
│   │   ├── layouts/            # App navigation & sidebar layout
│   │   ├── pages/              # Dashboard, Workspace, Settings
│   │   └── services/           # API client services & TanStack queries
│   └── package.json            # Frontend dependency specifications
├── meet-capture-ext/           # Chrome extension for real-time Google Meet capture
├── results/                    # Benchmark run results & LLM caches (gitignored)
├── scripts/
│   └── run_ai_evals.py         # Resumable AI benchmark runner with 3-tier scorer
├── tests/
│   ├── data/v3.1/              # 64-case golden evaluation dataset
│   ├── test_v3_1_benchmark.py # v3.1 contract and regression test suite
│   └── test_v3_2_candidate.py # v3.2 candidate contract & regression test suite
└── requirements.txt            # Python backend dependencies
```

---

## ⚡ Quick Start

### Prerequisites
- Python 3.11+
- Node.js 18+ & npm
- Google Gemini API Key
- Supabase Project & Qdrant instance (local or cloud)

### 1. Backend Setup

```bash
# Clone the repository
git clone https://github.com/Lalla-dev/Rerir.git
cd Rerir

# Create and activate virtual environment
python -m venv venv
venv\Scripts\activate   # Windows
# source venv/bin/activate  # macOS/Linux

# Install dependencies
pip install -r requirements.txt

# Configure environment variables
cp .env.example .env
# Edit .env and supply GEMINI_API_KEY, SUPABASE_URL, SUPABASE_KEY, etc.

# Start FastAPI backend server
uvicorn main:app --reload --port 8000
```

### 2. Frontend Setup

```bash
cd frontend

# Install npm dependencies
npm install

# Start development server
npm run dev
# The UI will be available at http://localhost:5173
```

### 3. Run Benchmark & Unit Tests

```bash
# Run offline contract & regression tests
pytest tests/ -v

# Run AI evaluation benchmark (respects LLM cache & resume checkpoint)
python scripts/run_ai_evals.py v3.2
```

---

## 📊 Project Status & Latest Progress

> [!NOTE]
> *This section is maintained as a living log of current development progress, benchmark runs, and operational milestones.*

### Current Focus: AI Capture Engine v3.2 Benchmark & Private Alpha Roadmap

Today's work focused on three critical milestones: **finalizing Experiment B**, **surgically repairing Rule 7 in candidate prompt v3.2**, and conducting an **uncompromising current-state architectural audit**.

---

### 1. Experiment B Officially Frozen (64 / 64 Cases Complete)

Experiment B evaluated the refined **capture_v3.1** prompt against the 64-case golden benchmark dataset (`v3.1_dataset.json`) on Google Gemini 2.5 Flash at `temperature=0`.

| Metric | Authoritative Result | Context / Comparison |
| :--- | :---: | :--- |
| **Cases Evaluated** | **64 / 64** (100%) | Completed across 4 daily supervised batches |
| **Accuracy** | **75.0%** (48 / 64) | Baseline v3.0: 83.9% \| Experiment A: 87.5% |
| **Founder Trust Score** | **96.6 / 100** | Strict penalty scoring for phantom entities & unwarranted mutations |
| **False Positive Rate** | **52.9%** | Driven by overgeneralized contact merge actions |
| **Hallucination Rate** | **32.8%** | Spurious proposals emitted on routine messages |
| **Wrong Contact Merges** | **15 cases** | Primary regression identified in prompt Rule 7 |
| **Target-Aware Merging (B3)** | **100% (Passed)** | Surgical target-aware prompt clause successfully preserved |

> **Root Cause Diagnosis:** Rule 7 in prompt v3.1 overgeneralized "known contact" identification into a mandatory `merge_contact` emission, creating false positive merges across 14 routine communications.

---

### 2. Candidate Prompt v3.2 & Surgical Rule 7 Correction

To eliminate the 15 wrong contact merges without sacrificing target-aware duplicate resolution:
1. **Designed `capture_v3.2.json` (v3.2.0):**
   - Routine messages from an already-known contact MUST NOT emit `merge_contact`.
   - `merge_contact` is permitted ONLY when there is genuine identity ambiguity or explicit deduplication required.
   - Preserves target-aware merge behavior (`target_contact_id: "c2"`).
2. **Added Contract & Regression Coverage:** Implemented [tests/test_v3_2_candidate.py](file:///c:/Users/Shubham/Desktop/ai-workspace/tests/test_v3_2_candidate.py) with 19 tests validating prompt structure, formatting, and edge cases.
3. **Live Targeted Regression Checkpoint (14 Cases):**
   - Executed live against Gemini 2.5 Flash (`temperature=0`).
   - Achieved **11 / 14 passed (78.6%)** with **0 invalid `merge_contact` emissions** on routine known contacts, validating the surgical fix.

---

### 3. Full 64-Case v3.2 Benchmark Complete (Authoritative Golden Run)

The full 64-case golden evaluation dataset (`tests/data/v3.1/v3.1_dataset.json`) was executed against candidate prompt **capture_v3.2** on Google Gemini 2.5 Flash at `temperature=0`:

| Metric | v3.2 Authoritative | Experiment B (v3.1) | Experiment A (v3.0) | Baseline v3.0 (56 cases) |
| :--- | :---: | :---: | :---: | :---: |
| **Cases Evaluated** | **64 / 64** (100%) | 64 / 64 | 64 / 64 | 56 / 56 |
| **Accuracy** | **92.2%** (59 / 64) | 75.0% (48 / 64) | 87.5% (56 / 64) | 83.9% (47 / 56) |
| **Founder Trust Score** | **98.8 / 100** | 96.6 / 100 | 97.4 / 100 | 97.9 / 100 |
| **False Positive Rate** | **20.0%** (4 FP, 16 TN) | 52.9% (18 FP, 16 TN) | 26.5% (9 FP, 25 TN) | 20.0% (5 FP, 20 TN) |
| **Hallucination Rate** | **23.8%** (29 quotes) | 32.8% (45 quotes) | 31.0% | 34.0% |
| **Wrong Contact Merges** | **0** | 15 cases | 0 cases | 0 cases |
| **Target-Aware Merging (B3)** | **100% (Passed)** | 100% (Passed) | N/A | N/A |
| **Average Latency** | **9.97s** | 11.41s | 11.02s | 9.87s |
| **Total Cost** | **$0.0163** | $0.0164 | $0.0162 | $0.0145 |

- **Zero False Contact Merges:** The surgical Rule 7 fix completely eliminated the 15 wrong contact merges from Experiment B without sacrificing target-aware deduplication.
- **Flawless Negative Control Restraint:** 100% pass rate across spam (`D2`), newsletters (`D1`), fragments (`D3`), non-actionable chatter (`D4`), and routine check-ins (`D6`).
- **Perfect 100% Categories:** 15 out of 20 categories achieved 100% accuracy (`A1`, `A5`, `B3`, `C1`, `C3`, `D1`, `D2`, `D3`, `D4`, `D5`, `D6`, `E2`, `F1`, `F2`, `F3`).
- **Itemized Failures:** Only 5 failures across the entire 64-case suite (92.2% pass rate), all of which are borderline commercial/semantic classifications under review.

---

### 4. Comprehensive Repository Implementation Audit

Conducted an empirical, read-only audit of the entire codebase across 12 functional dimensions to establish ground truth for MVP delivery:

- **AI Engine Quality:** **80% Complete.** Highly robust prompt builder, structured Pydantic extraction, comprehensive 64-case benchmark harness, and audit logging.
- **Database Layer:** **75% Complete.** 7 comprehensive PostgreSQL migrations with RLS, audit logs, and token encryption.
- **Critical Architectural Gaps Identified:**
  1. *Dual Backend State:* Monolithic V1 endpoints in `main.py` query local Qdrant vectors directly, while modern V2 routes ([contacts.py](file:///c:/Users/Shubham/Desktop/ai-workspace/backend/api/v2/contacts.py) and [ingest.py](file:///c:/Users/Shubham/Desktop/ai-workspace/backend/api/v2/ingest.py)) were left **unmounted** (returning `404`).
  2. *Contact Commit Dropped:* `commit_capture()` in `capture.py` handles memories, deals, and followups, but drops approved `create_contact` and `merge_contact` proposals.
  3. *Missing Workspace Routes:* Frontend `RelationshipWorkspace.tsx` calls legacy workspace endpoints that were absent from `main.py`.
  4. *Deployment Infrastructure:* No Dockerfile, docker-compose, or CI/CD pipelines currently exist.
- **12-Hour Path to Private Alpha Defined:** Focus immediately on mounting V2 routes, wiring contact persistence in `commit_capture()`, restoring workspace endpoints, creating a Supabase user provisioning trigger, and containerizing via Docker.

---

### Historical Benchmark Progression

```
Baseline v3.0 (56 cases): 83.9% (47/56)
Experiment A  (64 cases): 87.5% (56/64) [v3.0 Prompt on Golden Dataset]
Experiment B  (64 cases): 75.0% (48/64) [v3.1 Prompt — Frozen Baseline]
Experiment v3.2 (Targeted): 78.6% (11/14) [Surgical Rule 7 fix — 0 false merges]
Experiment v3.2 (Full):   92.2% (59/64) [Authoritative Golden Run — 98.8 Trust, 0 wrong merges]
```

---

## 📄 License

This repository is licensed under the Apache 2.0 License.
