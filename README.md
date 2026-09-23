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
│   │   └── prompts/            # Auditable prompt versions (v1, v2, v3, v3.1)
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
│   └── test_v3_1_benchmark.py # Contract and regression test suite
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
pytest tests/test_v3_1_benchmark.py -v

# Run AI evaluation benchmark (respects LLM cache)
python scripts/run_ai_evals.py v3.1
```

---

## 📊 Project Status & Latest Progress

> [!NOTE]
> *This section is maintained as a living log of current development progress, benchmark runs, and operational milestones.*

### Current Focus: AI Capture Engine Evaluation (Experiment B)

We are currently validating the **capture_v3.1** prompt against the 64-case golden benchmark dataset (`v3.1_dataset.json`). Evaluations are conducted in supervised batches adhering to the Gemini 2.5 Flash free-tier quota (20 Requests Per Day) with strict 14 RPM pacing and cached persistence.

#### Checkpoint Summary (September 23, 2026)

| Metric | Status | Details |
| :--- | :---: | :--- |
| **Cases Evaluated** | **60 / 64** | **93.75% Complete** across 3 daily batches |
| **Cases Remaining** | **4 Cases** | Final batch: `F2_milestone_in_pleasantry_01`, `F2_milestone_promotion_01`, `C6_passive_competitor_01`, `C4_competitive_threat_01` |
| **Active Prompt** | `capture_v3.1_resilient` | Version `3.1.0` (`backend/ai/prompts/capture_v3.1.json`) |
| **Active Model** | `gemini-2.5-flash` | Temperature = 0 (Deterministic structured JSON) |
| **Scoring Contract** | 3-Tier Scorer | Required Actions, Allowed Secondary Actions, Forbidden Actions |
| **Infrastructure Errors** | **0** | Clean execution with 0 quota failures recorded as model errors |
| **Resume State File** | Preserved | `results/resume_gemini-2.5-flash_v3.1.jsonl` (60 verified successful entries) |

#### Multi-Batch Progression Log

```
[=======================================================>...] 60/64 Cases (93.8%)

• Batch 1 (Sep 14): Cases  1–20  [20/20 fresh calls] ── 17 passed, 3 raw observations
• Batch 2 (Sep 22): Cases 21–40  [20/20 fresh calls] ── 16 passed, 4 raw observations
• Batch 3 (Sep 23): Cases 41–60  [20/20 fresh calls] ── 12 passed, 8 raw observations
• Batch 4 (Next):   Cases 61–64  [4 remaining cases]   ── Will complete full 64/64 benchmark
```

#### Historical Benchmark Comparison

- **Frozen v3.0 Baseline (56 cases):** **83.9%** (47 / 56 passed)
- **Experiment A (v3.0 Prompt on v3.1 Dataset):** **87.5%** (56 / 64 passed, 8 failures)
- **Experiment B (Refined v3.1 Prompt on v3.1 Dataset):** **In Progress** (60 / 64 completed — authoritative report will be compiled upon 64/64 completion)

---

## 📄 License

This repository is licensed under the Apache 2.0 License.
