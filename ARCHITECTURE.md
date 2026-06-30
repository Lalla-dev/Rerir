# Rerir Architecture

## Core Philosophy
Rerir is an AI-first CRM that operates entirely through a **Capture Engine**. Instead of manually entering data, users connect integrations or upload unstructured text, which the system processes, categorizes, and translates into CRM state changes via an event-driven proposal system.

## Subsystems

### 1. Ingestion Layer (Adapters)
External integrations (Google Calendar, Gmail, Slack) interact with the application through Adapters (`backend/adapters/`). Adapters perform a single role: they translate vendor-specific payloads into a unified `CaptureRequest` format. They contain zero business logic.

### 2. Capture Engine (`backend/api/v2/capture.py`)
The heart of the application. The Capture Engine receives a `CaptureRequest` and uses an AI model (Gemini) with a strict structured JSON schema to generate a `CaptureResponse`. A response consists of a unified list of `CaptureProposal`s.

### 3. Proposal System
A `CaptureProposal` is an AI-suggested mutation to the CRM state (e.g., `create_contact`, `create_deal`, `log_interaction`).
- **Low Risk**: Proposals that are purely additive (like creating a contact) can be auto-committed by background sync tasks.
- **High Risk**: Destructive or complex changes (like updating a deal stage) are held in a pending state until a human reviews them in the `ProposalReview` modal.

### 4. Event Bus
When a proposal is committed, the changes are applied to the primary datastore, and a `DomainEvent` is published to an in-memory or Redis-backed Event Bus (`dispatcher.py`). Other subsystems (like the Relationship Engine) listen for these events to recompute scores, trigger follow-ups, or index vectors.

### 5. Relationship Engine
As data flows through the Event Bus, text interactions are embedded into Qdrant to form the `Relationship Memory`. This powers AI context injection and relationship health scoring.

### 6. Background Queue (Postgres-Backed)
Bulk data operations (CSV imports, bulk email syncing) are routed into a `background_jobs` Postgres table. Async workers poll this table, executing the Capture Engine pipeline out-of-band to prevent HTTP request blocking.

## Deployment & State
- **Primary Datastore**: Supabase (PostgreSQL) — holds entities (Contacts, Deals, Followups).
- **Vector Datastore**: Qdrant — holds embeddings, sync history, and deduplication events.
- **Background State**: Postgres `background_jobs` table.
- **AI Provider**: Google Gemini API.
