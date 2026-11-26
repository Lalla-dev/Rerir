# RERIR — MASTER IMPLEMENTATION PLAN & PRIVATE ALPHA ROADMAP

> **Document Status:** Central Implementation Reference (v1.3 — Checkpoint 1C.1b Capture Proposal Hardening & Checkpoint 1C.2 Dry-Run Ready)  
> **Revision Date:** 2026-11-27  
> **Repository Checkpoint:** Branch `backend-cleanup-backup` · HEAD `2038ba786cc3c3794ccde632d7b15e4f84907fcd`  
> **Target Supabase Project:** `zoyozvgeipxawsoeycob` (`ap-south-1`)  
> **Frozen AI Capture Benchmark:** `capture_v3.2` — **59/64 (92.2% accuracy, 98.8/100 Founder Trust, 0 wrong merges)**  
> **Preserved Boundaries:** Migrations `0001`–`0007`, frozen v3.2 benchmark assets, Qdrant collections, and unrelated `job-tracker-ext/` directory.

---

## 1. Executive Assessment of Rerir's Current Implementation

Rerir has strong foundational building blocks—specifically a benchmark-validated AI Capture prompt (`capture_v3.2.json` at 92.2% accuracy), a working AES-256-GCM encryption module (`backend/crypto.py`), a well-structured Postgres schema across migrations `0001`–`0007`, a modern React 19 + TypeScript frontend shell, and a clean V2 capture/commit loop in `backend/api/v2/capture.py`—**but the application is currently non-functional end-to-end due to five structural fractures:**

1. **Unapplied Database & Missing User Provisioning:** The target Supabase project (`zoyozvgeipxawsoeycob`) has **0 of 18 application tables** applied (`0001`–`0007` have not been executed), and there is **no `auth.users` signup trigger or bootstrap endpoint** to create `public.tenants` and `public.users` rows when a new user registers.
2. **Critical Authentication & Environment Failures:**
   - `backend/api/deps.py:74-95` contains an authentication bypass where any invalid, expired, malformed, or forged Bearer JWT falls into `except Exception:` and receives `{"tenant_id": "demo-tenant-id", "is_admin": True}`.
   - `frontend/.env.local` points to the **old Supabase project** (`https://uxyvadidakddtwuinxib.supabase.co`) instead of `zoyozvgeipxawsoeycob`, guaranteeing JWT verification failure across frontend and backend.
   - `test_token.txt` is currently tracked in Git (`git ls-files test_token.txt`).
3. **Split-Brain V1 (Qdrant-Only) vs. V2 (Postgres + Qdrant) Backend:** `main.py` (2,091 lines) still exposes ~30 unauthenticated, non-tenant-scoped V1 Qdrant endpoints (`/memory`, `/meeting`, `/followup`, `/followups`, `/deal`, `/deals`, `/search`, `/pipeline-insights`, `/calendar/*`) alongside V2 Postgres routers. Meanwhile, the V3.1 frontend calls endpoints that **do not exist** (`/profile`, `/contact/{name}/relationship-context`, `/api/contacts/{name}/score`, `/contact/{name}/email/compose`, `/contact/{name}/email/save`) or crashes on schema mismatches (`People.tsx` expects `c.name` while `/api/v2/contacts` returns `canonical_name`; `PriorityBoard.tsx` expects `RawContact[]` while `/contacts` returns `string[]`).
4. **No Durable Ingestion Queue or Real External Integrations:**
   - `backend/api/v2/integrations.py` crashes at runtime with `AttributeError` because it references `main.INTEGRATION_COLLECTION`, `main.SYNC_HISTORY_COLLECTION`, and `main.EXTERNAL_EVENTS_COLLECTION`—none of which exist in `main.py`.
   - `backend/workers.py:run_sync_job` generates fake `_get_demo_items()`, and `main.py:/calendar/*` uses an in-memory `_calendar_tokens = {}` mock.
   - Google OAuth credentials (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`) are not yet configured in `.env`.
5. **Broken Internal Wiring:**
   - `EventDispatcher.publish()` invokes `asyncio.create_task()` inside synchronous FastAPI routes (`commit_capture`), failing with `RuntimeError: no running event loop`.
   - `main.update_relationship_context()` is a no-op stub, and `generate_and_cache_intelligence()` writes Qdrant metadata **without** `tenant_id`, making it invisible to tenant-filtered workspace queries.
   - `CompanyRepository` and `UserRepository` inherit `has_soft_delete=True`, but `companies` and `users` lack a `deleted_at` column.
   - `undo_capture` filters `deals` by `capture_event_id`, which does not exist on `deals` in `0001`–`0007`.

**Bottom Line:** Rerir does **not** need a rewrite. It needs disciplined, dependency-ordered engineering to unify its security boundary, deploy migrations `0001`–`0008`, establish its own Supabase-backed durable event queue and Python worker loop (with **zero** n8n, Redis, or Kafka), align frontend/backend contracts around Postgres as the source of truth + Qdrant as semantic memory, and wire real Google OAuth + Gmail + Google Calendar synchronization.

---

## 2. Verified Current Architecture and Data Flow

### 2.1 Verified Repository & Environment Snapshot

| Dimension | Verified Actual State |
|---|---|
| Git Branch / HEAD | `backend-cleanup-backup` · `2038ba786cc3c3794ccde632d7b15e4f84907fcd` |
| Uncommitted Tracked Files (4) | `main.py` (+3/-1 HF `token=False` fix), `backend/database/migrations/0007_beta_operations.sql` (+8 RLS policy), `backend/database/combined_migrations.sql` (+53 appended `0007`), `tests/test_private_alpha_bridge.py` (+48 regression tests) |
| Untracked Separate Project | `job-tracker-ext/` (separate project; untouched) |
| Tracked Sensitive Artifact | `test_token.txt` (tracked by Git; written by `scripts/seed_user.py`) |
| Backend `.env` Keys Present | `SUPABASE_URL` (`zoyozvgeipxawsoeycob`), `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (`sb_secret_...` 41-char format), `SUPABASE_JWT_SECRET`, `RERIR_TOKEN_ENCRYPTION_KEY` (valid 32-byte urlsafe-base64), `GEMINI_API_KEY`, `RERIR_ENV`, `RERIR_CAPTURE_PROMPT_VERSION` |
| Backend `.env` Keys Missing | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `QDRANT_URL` (defaults to `http://localhost:6333`), `SENTRY_DSN` |
| Frontend `frontend/.env.local` | **MISMATCH:** `VITE_SUPABASE_URL="https://uxyvadidakddtwuinxib.supabase.co"` (old project!), `VITE_SUPABASE_ANON_KEY` (old project!), `VITE_API_BASE_URL="http://localhost:8000"` |
| Python `.venv` Packages | `fastapi`, `supabase`, `qdrant_client`, `google.generativeai`, `sentence_transformers`, `cryptography`, `httpx`, `googleapiclient`, `google.oauth2`, `pytest` **INSTALLED**; `google_auth_oauthlib` **NOT_INSTALLED** (`httpx` can handle OAuth2 token exchange directly with zero new dependencies) |
| Supabase Live State (`zoyozvgeipxawsoeycob`) | Auth (`GoTrue v2.197.0`) and PostgREST responding; **0 of 18** application tables exist; migrations `0001`–`0008` unapplied |
| Qdrant Local State | Existing collections (`memories`, `meetings`, `followups`, `deals`, `ai_metadata`, etc.) present locally and must be preserved |

### 2.2 Current (Broken) vs. Target (Private Alpha) Data Flow

```mermaid
flowchart LR
    subgraph Current_Fragmented["Current State (Fragmented)"]
        FE1["React Frontend\n(Old Supabase URL!)"] -->|Broken/Missing Endpoints| V1["main.py Legacy V1\n(Unauthenticated Qdrant)"]
        FE1 -->|Bearer JWT| V2["backend/api/v2/*\n(Bypassable deps.py)"]
        V2 -->|0/18 tables| SB1["Supabase (Empty)"]
        V2 -->|AttributeError| INT1["integrations.py\n(Mocked / Broken)"]
    end

    subgraph Target_Alpha["Target Private Alpha Architecture"]
        FE2["React Frontend\n(zoyozvgeipxawsoeycob)"] -->|Fail-closed JWT| API["FastAPI Backend\n(V2 Unified API)"]
        GMAIL["Gmail API\n& Calendar API"] -->|Native Python Sync Worker| QUEUE["Supabase Postgres\n(incoming_events + RLS + RPCs)"]
        QUEUE -->|Lease-Fenced Worker| CAP["AI Capture Engine\n(Frozen capture_v3.2 + Gemini)"]
        CAP -->|Atomic Proposals| PG["Supabase Postgres\n(Source of Truth:\ncontacts, companies,\ninteractions, deals,\nfollowups, audit_logs)"]
        API -->|Proposal Review & Commit| PG
        API -->|Tenant-Scoped Vectors| QD["Qdrant\n(Semantic Memory\n& Retrieval)"]
        PG -->|Commit Hook| QD
    end
```

---

## 3. Existing Completed Components (`VERIFIED COMPLETE`)

Every component below was directly inspected in code and verified to perform its intended contract cleanly without requiring a rewrite:

| Component | Exact Files | Verification Basis |
|---|---|---|
| **AI Capture v3.2 Prompt & Shared Prompt Builder** | `backend/ai/prompts/capture_v3.2.json`, `backend/ai/prompt_builder.py` | Frozen benchmark verified at 59/64 (92.2% accuracy, 98.8/100 Founder Trust, 0 wrong contact merges). `get_configured_prompt_version()` enforces explicit version in `private_alpha`/`production` without silent `v1` fallback. |
| **AES-256-GCM Token Encryption Core** | `backend/crypto.py`, `tests/test_crypto.py` | Implements `encrypt_token()`, `decrypt_token()`, and `rotate_key()` using 96-bit random nonces, 256-bit `RERIR_TOKEN_ENCRYPTION_KEY`, and `cryptography.hazmat.primitives.ciphers.aead.AESGCM`. Comprehensive unit tests cover round-trip, wrong key, tampering, missing/invalid key, and rotation. |
| **Frozen Benchmark Suite & Evaluation Artifacts** | `tests/data/v3.1/v3.1_dataset.json`, `results/gemini-2.5-flash_v3.2_20261001_222334.json`, `results/benchmark_v3.2_20261001_222334.md`, `PAUSE_STATE.md` | Complete 64/64 verified record; must remain strictly untouched. |
| **Per-Identity Rate-Limiting Middleware** | `backend/middleware/rate_limit.py`, `tests/test_rate_limit.py` | Thread-safe token bucket with separate standard and AI route limits, SHA-256 identity hashing (never stores raw JWT/API key in memory), and `/live`, `/ready`, `/health` exemptions. |
| **Request ID & Structured JSON Logging** | `main.py:42-98` | `ContextVar`-backed `X-Request-ID` propagation into structured JSON logs. |
| **V2 Contacts REST Router** | `backend/api/v2/contacts.py` | Full tenant-scoped CRUD with sorting allowlist, pagination bounds, and PostgREST `409 Conflict` mapping for duplicate name/email constraints (depends on Phase 1 auth fix and DB deployment). |
| **Capture Input/Output Pydantic Schemas** | `backend/api/v2/schemas.py` | Strongly typed `CaptureRequest`, `CaptureResponse`, `CaptureProposal`, `CommitRequest`, `CommitResponse`, `ContactCreate`/`Update`/`Response`. |
| **Legacy Migrations `0001`–`0007` Source Files** | `backend/database/migrations/0001_*` through `0007_beta_operations.sql` | Preserved SQL history defining 18 application tables and core enums (unapplied to live DB, with known gaps closed additively by `0008`). |
| **Frontend Proposal Review & Capture Bar UI Components** | `frontend/src/components/capture/CaptureBar.tsx`, `frontend/src/components/capture/ProposalReview.tsx`, `frontend/src/components/InboxFeed.tsx`, `frontend/src/components/trust/TrustLayer.tsx` | Complete React UI for submitting text captures, reviewing/editing/accepting/rejecting proposals, confidence reasons, feedback, and undo triggers (needs routing/wiring to background feed). |

---

## 4. Incomplete, Broken, and Missing Components (Full Classification Inventory)

| Area / Component | Exact Files | Classification | Verified Reality / Gap |
|---|---|---|---|
| **JWT & Admin Auth Dependencies** | `backend/api/deps.py` | `BROKEN` | `get_current_user_from_db()` catches `Exception` (including `HTTPException` & `AuthApiError`) and returns `{"tenant_id": "demo-tenant-id", "is_admin": True}`. `get_db()` swallows `auth.get_user` errors and queries `users` unscoped. |
| **API-Key Auth & Tenant Identity** | `backend/api/deps.py:41-72` | `BROKEN` | Queries plaintext `api_keys.key`; passes `SUPABASE_SERVICE_ROLE_KEY` into anon-key `get_db_client()` (fails with `sb_secret_...`); guesses a human user via `users.order("created_at").limit(1)`. |
| **Supabase Service-Role Client** | `backend/database/connection.py` | `NOT IMPLEMENTED` | Only has `get_db_client(token)` initialized with `SUPABASE_ANON_KEY`. Needs `get_service_db_client()` using `create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)` directly. |
| **Database Schema Deployment (`0001`–`0008`)** | `backend/database/migrations/`, `combined_migrations.sql` | `BLOCKED` | 0/18 tables exist in `zoyozvgeipxawsoeycob`. Migration `0008` is designed (Phase 2I.5) but not created or executed awaiting authorization. |
| **User Signup Tenant/Profile Provisioning** | `0001`–`0007`, `frontend/src/pages/Auth.tsx` | `NOT IMPLEMENTED` | `supabase.auth.signUp()` creates `auth.users` only; no DB trigger or backend bootstrap creates `public.tenants` + `public.users`. |
| **Frontend Supabase Configuration** | `frontend/.env.local` | `BROKEN` | Points to old Supabase project `uxyvadidakddtwuinxib.supabase.co` instead of `zoyozvgeipxawsoeycob.supabase.co`. |
| **Frontend Token Retrieval (AppLayout / BetaDashboard)** | `frontend/src/layouts/AppLayout.tsx:48,74`, `frontend/src/pages/BetaDashboard.tsx:25` | `BROKEN` | Reads `localStorage.getItem("access_token")` (always `null` with Supabase JS v2) and hardcodes `http://127.0.0.1:8000` instead of using `services/api.ts`. |
| **Canonical `RerirEvent` & Normalizers** | `backend/adapters/gmail.py`, `calendar.py`, `meet.py`, `webhook.py` | `PARTIALLY IMPLEMENTED` | Existing adapters output `CaptureRequest` only; no typed `RerirEvent` envelope, `external_id`, `idempotency_key`, `occurred_at`, Gmail MIME/thread parser, or Google Calendar attendee/timestamp normalizer. |
| **Durable Event Queue & Lease-Fenced Worker** | `backend/workers.py`, `backend/api/v2/ingest.py` | `NOT IMPLEMENTED` | No `incoming_events` table, no claim/heartbeat/checkpoint/complete/fail/replay RPCs, no standalone Python worker process. `workers.py` only has synchronous `process_background_job` and mocked `run_sync_job`. |
| **AI Capture Pipeline (`process_capture` / `commit_capture`)** | `backend/api/v2/capture.py` | `PARTIALLY IMPLEMENTED` | Core extraction and contact-first commit work in unit tests, but: (a) lacks `RequestOptions(timeout=60, retry=NO_SDK_RETRY)`, (b) doesn't persist `raw_extraction`, (c) `commit_capture` doesn't resolve/link `companies` or update `contacts.last_interaction_at`, (d) `undo_capture` queries non-existent `deals.capture_event_id`, (e) `get_feed` ignores `auth_tenant_id`, (f) sync `commit_capture` calls `dispatcher.publish()` (`asyncio.create_task` fails outside event loop). |
| **Repository Layer (`companies`, `users`, `deals`, `followups`, `interactions`)** | `backend/repositories/*.py` | `BROKEN` | `CompanyRepository` & `UserRepository` default to `has_soft_delete=True` (table lacks `deleted_at`). Helper methods on `Company`, `Deal`, `Followup`, `Interaction`, `User` repos omit explicit `.eq("tenant_id", self.auth_tenant_id)`. |
| **Relationship Intelligence, Timeline & Context** | `main.py`, `backend/events/handlers/relationship.py` | `BROKEN` | `update_relationship_context()` is a stub; `generate_and_cache_intelligence()` omits `tenant_id` in Qdrant; `/contact/{name}/relationship-context` and `/api/contacts/{name}/score` called by `RelationshipWorkspace.tsx` return `404`; `/search` has no auth or `tenant_id` filter; timeline reads only legacy Qdrant rather than Postgres `interactions` + Qdrant semantic search. |
| **Legacy V1 Endpoints in `main.py`** | `main.py:481-2069` | `BROKEN` | ~25 endpoints lack auth and `tenant_id` isolation (`/memory`, `/meeting`, `/followup*`, `/deal*`, `/search`, `/pipeline-insights`, `/contact/*/email-*`, `/meeting/process`, `/calendar/*`, `/test-gemini`). |
| **Frontend Pages & Service Contracts** | `PriorityBoard.tsx`, `People.tsx`, `RelationshipWorkspace.tsx`, `services/priorityBoard.ts`, `services/workspace.ts` | `BROKEN` | `PriorityBoard` calls missing `/profile` and treats `/contacts` (`string[]`) as objects; `People` expects `c.name` instead of `c.canonical_name`; `RelationshipWorkspace` fails `Promise.all` on 404 `/relationship-context`; `InboxFeed` not mounted on a primary review route. |
| **Google OAuth, Gmail Sync & Calendar Sync** | `backend/api/v2/integrations.py`, `main.py:1871-2059`, `frontend/src/pages/Integrations.tsx`, `Onboarding.tsx` | `BROKEN` / `NOT IMPLEMENTED` | `integrations.py` crashes (`AttributeError: main.INTEGRATION_COLLECTION`); `main.py:/calendar/*` is 100% mocked; `workers.py:run_sync_job` fabricates `_get_demo_items()`; frontend OAuth buttons disabled; Google Cloud OAuth credentials missing in `.env`. |
| **Health & Admin Beta Stats** | `backend/api/health.py`, `backend/api/v2/admin.py` | `PARTIALLY IMPLEMENTED` | `health.py` queries RLS-protected `capture_events` with anon key and hardcodes `"queue": "ok"`, `"oauth": "ok"`. `admin.py` filters `capture_proposals.status == "committed"` (invalid enum value) and selects `capture_events.updated_at` (missing before `0008`). |
| **Legacy `n8n_workflows/` & `redis` Dependency** | `backend/n8n_workflows/`, `requirements.txt:14` | `REQUIRES DECISION` | Architectural direction specifies Rerir owns its integration engine without n8n or Redis; decide whether to archive/remove unused `backend/n8n_workflows/` and unused `redis` package in Phase 7 cleanup. |

---

## 5. Independently Verified Phase 2I.5 Security & Reliability Findings

Every finding from Phase 2I.5 was re-verified directly against source files and `0001`–`0007`:

1. **Critical Auth Bypass (`backend/api/deps.py:74-95`):** Confirmed. `get_current_user_from_db()` wraps `db.auth.get_user(token)` and `HTTPException(401/403)` inside `except Exception:` and returns `{"tenant_id": "demo-tenant-id", "is_admin": True}`. Any non-empty bogus Bearer token passes `require_admin()`. Must fail closed and never swallow `HTTPException`. `get_db()` (lines 19–39) must likewise fail closed with `401` on invalid JWTs.
2. **`integration_connections` OAuth Token Lockdown (`0004:27-37`, `0005:6-9`):** Confirmed. Plaintext `access_token` and `refresh_token` still exist from `0004`, and RLS is not enabled on `integration_connections`. Migration `0008` must drop plaintext token columns, enable `FORCE ROW LEVEL SECURITY`, revoke all `anon`/`authenticated` table privileges, grant `authenticated` **read-only column-level `SELECT`** on non-secret metadata columns only (`id`, `tenant_id`, `user_id`, `provider`, `mode`, `status`, `account_email`, `scopes`, `token_expires_at`, `last_synced_at`, `created_at`, `updated_at`), and route **all** mutations (`INSERT`/`UPDATE`/`DELETE`) exclusively through backend `get_service_db_client()` using `backend/crypto.py` AES-256-GCM encryption.
3. **API Key Identity Model (`0004:4-10`, `deps.py:53-70`):** Confirmed. `api_keys` uses plaintext `key TEXT UNIQUE NOT NULL` with no RLS, and `deps.py` guesses a human user via `users.order("created_at").limit(1)`. Migration `0008` replaces plaintext `key` with SHA-256 `key_hash TEXT NOT NULL UNIQUE` + `key_prefix`, adds `scopes`, `is_active`, `expires_at`, `last_used_at`, and optional `user_id UUID NULL REFERENCES public.users(id)` enforced by a same-tenant trigger (`enforce_api_key_user_same_tenant`). `capture_events.user_id` becomes nullable (`DROP NOT NULL`) so tenant-only automation keys never fabricate or infer a human user.
4. **Supabase `sb_secret_...` Service-Role Client Compatibility (`backend/database/connection.py`):** Confirmed. Local `.env` uses Supabase's modern 41-char `sb_secret_...` format. Passing `sb_secret_...` into `get_db_client(service_key)` (which creates an anon-key client and sets `postgrest.auth(service_key)`) fails. `get_service_db_client()` must initialize `create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)` directly.
5. **Deterministic Dual-Constraint Ingestion Idempotency & Ordered Dual Advisory Locks (`incoming_events`):** Confirmed and **hardened in v1.1**. The Phase 2I.5 draft used a single composite advisory lock (`hashtext(p_idempotency_key || ':' || p_source || ':' || p_external_id)`), which **fails to serialize** two concurrent calls that share *only* `idempotency_key` (with different `external_id`) or *only* `(source, external_id)` (with different `idempotency_key`). Migration `0008` replaces this with **two separate 64-bit `pg_catalog.hashtextextended` transaction advisory locks**—one for `('ie:idem:' || tenant_id || ':' || idempotency_key)` and one for `('ie:ext:' || tenant_id || ':' || source || ':' || external_id)`—acquired in **strictly ascending numeric order** (`min(h1, h2)` then `max(h1, h2)`) to guarantee deadlock-free serialization across both unique constraints, paired with explicit two-lookup conflict detection (`SQLSTATE 23505` -> `409 Conflict`).
6. **Uniform Lease Fencing Across All Worker RPCs & Honest Gemini Cancellation:** Confirmed. Every worker-owned RPC (`renew_incoming_event_lease`, `ensure_incoming_event_capture`, `record_incoming_event_extraction`, `complete_incoming_event_with_proposals`, and `fail_incoming_event`) must uniformly require `status = 'processing' AND lease_token = p_lease_token AND lease_expires_at > NOW()`. Because `asyncio.wait_for(asyncio.to_thread(...))` does not abort an in-flight HTTP/gRPC call, Gemini calls must use `generate_content_async(..., request_options=RequestOptions(timeout=60.0, retry=NO_SDK_RETRY))` with a lease duration of `120s` and `30s` heartbeats, checkpointing `raw_extraction` immediately so database persistence is strictly single-writer fenced even in the bounded crash/partition duplicate-LLM window.
7. **`incoming_events` Zero Authenticated Exposure:** Confirmed. `incoming_events` holds `raw_payload`, `raw_extraction`, `producer`, `last_error`, and `lease_token`. Revoke all `anon`/`authenticated`/`public` privileges (`service_role` and `postgres` only).
8. **Non-Destructive Capture Proposal Persistence & Schema Alignment (`0003`, `0005`, `0006`):** Confirmed. `capture_proposals.id` already defaults to `uuid_generate_v4()`; real columns are `proposal_type`, `proposed_data`, `confidence`, `reasoning`, `human_summary`, `confidence_reasons`, `source_context`, `status`. Replace delete-and-reinsert (which would cascade-delete `capture_feedback` and mutate UUIDs) with `proposal_index` ordinal `ON CONFLICT ... DO UPDATE ... WHERE status = 'pending'`. Add missing enum values (`proposal_type`: `'merge_contact'`; `proposal_status`: `'failed'`, `'undone'`), align `audit_logs` inserts to `(entity_id TEXT, details JSONB)`, add `deals.capture_event_id UUID REFERENCES capture_events(id)` for `undo_capture`, and add `capture_events` columns (`idempotency_key`, `tokens_used`, `llm_cost`, `updated_at`).
9. **Admin Replay Defense-in-Depth:** Confirmed. `admin_replay_dead_letter_event` enforces both FastAPI `require_admin` (binding `p_tenant_id` and `p_admin_user_id` exclusively from verified JWT) AND SQL-layer verification `EXISTS (SELECT 1 FROM public.users WHERE id = p_admin_user_id AND tenant_id = p_tenant_id AND is_admin = TRUE)` raising `42501` otherwise.
10. **[NEW — v1.1 Critical Audit Finding] `0001` `public.users` RLS Infinite Recursion (`42P17`):** `0001_initial_schema_up.sql:121-122` defines `"Users can view users in own tenant"` on `users` using `(SELECT tenant_id FROM users WHERE id = auth.uid())`, which self-references `users` under RLS and raises **`ERROR 42P17: infinite recursion detected in policy for relation "users"`** on every authenticated query across all 12 RLS tables on a clean Postgres/Supabase instance. Migration `0008` eliminates this by creating `SECURITY DEFINER` `public.get_auth_tenant_id()` (`SET search_path = pg_catalog, public`) and replacing all `0001`/`0003`/`0006`/`0007` policies with non-recursive `public.get_auth_tenant_id()` policies (`TO authenticated`, with explicit `WITH CHECK`).
11. **[NEW — v1.1 Critical Audit Finding] `0001` `public.users` Privilege Escalation & Tenant Hijack:** `0001_initial_schema_up.sql:124-125` grants `FOR UPDATE USING (id = auth.uid())` on `users` with no column restrictions and no `WITH CHECK`. Any authenticated user could directly call PostgREST `PATCH /rest/v1/users?id=eq.<uid>` with `{"is_admin": true, "tenant_id": "<victim_tenant_id>"}`. Migration `0008` revokes table-wide `UPDATE` on `public.users` from `authenticated`, grants column-level `UPDATE (display_name, has_completed_onboarding, updated_at)` only, and adds a `BEFORE UPDATE` immutability guard trigger blocking non-`service_role` changes to `id`, `tenant_id`, `email`, `role`, or `is_admin`.
12. **[NEW — v1.1 Critical Audit Finding] Six Unprotected Tables in `0004`/`0005` + `ai_audit_logs` Insert Gap + `pgcrypto` Schema Portability:**
    - `0004`/`0005` created `api_keys`, `integration_connections`, `background_jobs`, `audit_logs`, `rate_limit_overrides`, and `feature_flags` **without RLS**. On a clean Supabase project, default public schema privileges expose all 6 tables to `anon` and `authenticated`. Migration `0008` enables `FORCE ROW LEVEL SECURITY` and revokes `anon`/`authenticated`/`public` privileges on all 6, granting minimal safe reads only where required (`integration_connections` safe metadata columns, `background_jobs` own tenant, `feature_flags` read-only).
    - `0006` created only a `FOR SELECT` policy on `ai_audit_logs`. Rather than granting `authenticated` users direct `INSERT` (which would allow forging trusted AI audit records via PostgREST), Migration `0008` enforces `FORCE ROW LEVEL SECURITY` with **`service_role`-only writes** and tenant-scoped read-only `SELECT` for `authenticated`; Phase 3 updates `capture.py` (`commit_capture` / `undo_capture`) to write `ai_audit_logs` via `get_service_db_client()`.
    - On Supabase hosted Postgres, `pgcrypto` installs into the `extensions` schema (not `public`), so unqualified `digest()` can fail depending on `search_path`. Migration `0008` uses built-in `pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(key, 'UTF8')), 'hex')` (PostgreSQL 11+ native, zero extension schema dependency).
    - `integration_connections` uses `sync_cursors JSONB NOT NULL DEFAULT '{}'::jsonb` (storing independent `gmail_history_id` and `calendar_sync_token` cursors on the single `(tenant_id, 'google')` connection row without duplicating encrypted OAuth refresh tokens).

### 5.1 Git & Credential Security Investigation (`test_token.txt`)
Safe metadata-only inspection (zero raw contents printed) established:
- **What It Is:** `test_token.txt` (803 bytes, 3 dot-separated segments) is a real **ES256 Supabase Auth JWT** (`typ: JWT`, `role: authenticated`, `aud: authenticated`) generated by `scripts/seed_user.py`.
- **Target Project & Expiry:** Issued by the **deprecated** Supabase project `iss = https://uxyvadidakddtwuinxib.supabase.co/auth/v1` at `2026-07-13T13:44:44Z`, expired at `2026-07-13T14:44:44Z` (**expired >4 months ago**). It is **not** a `service_role` key, **not** a refresh token, and **cannot** authenticate against the active project `zoyozvgeipxawsoeycob`.
- **Git History Exposure:** Committed in `0f88736ea98254245a7e11098501401c101cb46e` (2026-07-26) and present on `main`, `backend-cleanup-backup`, `origin/main`, and `origin/backend-cleanup-backup` (`github.com/Lalla-dev/Rerir.git`). History filename scan confirmed **no `.env`, `frontend/.env.local`, `.pem`, `.p12`, or other credential files** were ever committed.
- **Exact Safe Remediation (Preserving All 4 Uncommitted Changes):**
  1. **Revocation / Rotation:**
     - **Active project (`zoyozvgeipxawsoeycob`):** **No rotation required** (zero credentials from this project appear in Git).
     - **Deprecated project (`uxyvadidakddtwuinxib`):** Delete the synthetic test user / revoke sessions in Supabase Auth or delete/archive the old project entirely.
  2. **Checkpoint 1A Repo Hygiene:** Add `test_token.txt` and `*.token.txt` to `.gitignore`, untrack and delete `test_token.txt` (`git rm --cached test_token.txt` + remove local file), and sanitize `scripts/seed_user.py` so it never writes JWTs to disk or misuses `SUPABASE_ANON_KEY`.
  3. **Optional History Scrub (Before Public Repo Release):** Because `0f88736e` is already on `origin`, purging the historical blob requires `git filter-repo --invert-paths --path test_token.txt` + force-pushing branches (after deleting `uxyvadidakddtwuinxib`). Not a blocker for Private Alpha once the old project is archived/deleted and the file is removed from HEAD.

---

## 6. Dependency Map — What Must Be Built First

```mermaid
flowchart TD
    P1["Phase 1: Security, DB Schema 0001-0008,\nUser Provisioning & Frontend Env Alignment"]
    P2["Phase 2: Canonical RerirEvent, Durable Queue\n& Lease-Fenced Python Worker Engine"]
    P3["Phase 3: AI Capture Pipeline Integration\n(Frozen v3.2, Checkpointing, Ordinal Proposals)"]
    P4["Phase 4: Relationship Intelligence Core\n(Entity Resolution, Unified Timeline, Qdrant RAG,\nFrontend Contract Reconciliation)"]
    P5["Phase 5: Native Google OAuth,\nGmail Sync & Google Calendar Sync"]
    P6["Phase 6: End-to-End Private Alpha Verification\n(8-Step Real Account Journey)"]
    P7["Phase 7: Refinement, Observability & Cleanup"]

    P1 --> P2
    P1 --> P4
    P2 --> P3
    P3 --> P4
    P1 --> P5
    P2 --> P5
    P3 --> P5
    P4 --> P6
    P5 --> P6
    P6 --> P7
```

**Strict Ordering Rules:**
- **Nothing can execute reliably until Phase 1 is complete** (tables exist, auth fails closed, new signups provision `tenants` + `users`, frontend points to `zoyozvgeipxawsoeycob`).
- **Phase 2 must precede Phase 3 and Phase 5** so both AI extraction and Gmail/Calendar sync flow through one durable, idempotent, lease-fenced ingestion pipeline rather than fragile `BackgroundTasks` lambdas.
- **Phase 3 must precede Phase 4 and Phase 5** so synced Gmail/Calendar events produce durable `capture_events` and `capture_proposals` without duplicates or broken commits.
- **Phase 4 and Phase 5 converge in Phase 6** to prove the full 8-step real-account journey before any Phase 7 polish begins.

---

## 7. Detailed Phased Implementation Roadmap

### Phase 1 — Security, Schema & Foundation (Decomposed into Checkpoints 1A–1E)
**Goal:** Establish a fail-closed auth boundary, deploy audited migrations `0001`–`0008` to `zoyozvgeipxawsoeycob`, enable automatic tenant/profile provisioning on user signup, remediate `test_token.txt`, and align frontend Supabase configuration—via five independently reviewable checkpoints.

#### Checkpoint 1A — Local Security Code Changes (Zero DB Writes, Zero SQL Execution)
- **Scope:**
  1. `backend/database/connection.py`: Add `get_service_db_client()` initializing `create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)` directly (`sb_secret_...` compatible).
  2. `backend/api/deps.py`: Remove the `demo-tenant-id`/`is_admin: True` fallback in `get_current_user_from_db()`, never swallow `HTTPException`, fail closed (`401`) in `get_db()`, update `get_db_webhook_compatible()` + add `require_api_scope()` for SHA-256 `api_keys.key_hash` lookup using `get_service_db_client()` with explicit optional `user_id` (zero human-user inference).
  3. `backend/crypto.py`: Retain existing AES-256-GCM implementation; add optional `enc:v1:` envelope support preserving 100% compatibility with `tests/test_crypto.py`.
  4. `backend/repositories/`: Fix `CompanyRepository` and `UserRepository` (`has_soft_delete=False`) and enforce explicit `.eq("tenant_id", self.auth_tenant_id)` across all repository helper methods.
  5. `backend/api/v2/profile.py` + mount in `main.py`: Add `GET /api/v2/profile` (and `/profile` alias) and `POST /api/v2/profile/onboarding-complete`.
  6. `scripts/bootstrap_private_alpha.py`: Hash-only API-key bootstrapper printing raw key once to stdout and storing only `key_hash` + `key_prefix`.
  7. Credential hygiene: Add `test_token.txt` & `*.token.txt` to `.gitignore`, untrack/remove `test_token.txt`, and sanitize `scripts/seed_user.py` (never write JWTs to disk).
- **Acceptance Criteria:** Clean `import main`, zero syntax/import errors, zero modifications to `0001`–`0007`, benchmarks, or `job-tracker-ext/`, and all 4 pre-existing uncommitted diffs preserved.
- **Approval Gate 1A:** Review `git diff` of local security code changes before proceeding to 1B.

#### Checkpoint 1B — Unit & Security Regression Tests (Offline, Mocked, Zero Live DB/Gemini Calls)
- **Scope:**
  1. Create `tests/test_phase1_security_and_auth.py` testing: missing/malformed/expired/forged JWT `401`, unprovisioned user profile `403` (`HTTPException` not swallowed), non-admin `403`, SHA-256 API-key lookup, tenant-only key preserves `auth_user_id=None`, user-bound key attaches `auth_user_id`, missing scope `403`, `get_service_db_client()` direct client creation, `CompanyRepository`/`UserRepository` non-soft-delete & tenant scoping, `profile` endpoints.
  2. Update `tests/test_private_alpha_bridge.py` API-key auth mocks for SHA-256 `key_hash` + `get_service_db_client()`.
  3. Execute offline `pytest` across all unit/security suites (`test_phase1_security_and_auth.py`, `test_private_alpha_bridge.py`, `test_crypto.py`, `test_rate_limit.py`, `test_capture_engine.py`, `test_background_jobs.py`, `test_feature_flags.py`, `test_repositories.py`).
- **Acceptance Criteria:** 100% of offline tests pass with zero skipped security assertions and zero live DB/Gemini calls.
- **Approval Gate 1B:** Review test report before creating Migration `0008` in 1C.

#### Checkpoint 1C — Migration `0008` Creation & Static SQL Review (No SQL Executed)
- **Scope:**
  1. Create `backend/database/migrations/0008_security_and_event_ingestion.sql` containing every audited object in Section 9 (ordered dual 64-bit advisory locks, `pg_catalog.sha256` backfill, `users` `42P17` RLS recursion fix, `users` self-escalation `UPDATE` column lockdown + immutability trigger, RLS + `REVOKE ALL` on all 6 unprotected `0004`/`0005` tables, `sync_cursors JSONB`, `ai_audit_logs` append-only insert policy, `deals.capture_event_id`, `relationship_contexts`, `handle_new_auth_user()` trigger, `proposal_index` ordinal upsert, uniform `lease_expires_at > NOW()` fencing, `SET search_path = pg_catalog, public` on all `SECURITY DEFINER` functions, and verified `REVOKE`/`GRANT` signatures).
  2. Sync `backend/database/combined_migrations.sql` (preserving `0001`–`0007` verbatim and adding `0008` cleanly with `ALTER TYPE` transaction safety).
  3. Run static cross-check script verifying every table, column, enum, trigger, policy, grant, and RPC signature.
- **Acceptance Criteria:** Complete `0008` SQL file passes 100% of static consistency checks; zero database writes executed.
- **Approval Gate 1C:** Explicit sign-off on the exact `0008` SQL artifact before live execution in 1D.

#### Checkpoint 1D — Migration Execution & Live Database Verification (`zoyozvgeipxawsoeycob`)
- **Scope:**
  1. Execute migrations `0001`–`0008` in order on `zoyozvgeipxawsoeycob`.
  2. Execute live verification probes (printing status only, zero secrets):
     - Confirm all **20 application tables** exist (`18` from `0001`–`0007` + `incoming_events` + `relationship_contexts`).
     - Confirm `anon` and `authenticated` receive `42501` / permission denied on `api_keys`, `incoming_events`, `audit_logs`, `rate_limit_overrides`, and `integration_connections` token/cursor columns.
     - Confirm `authenticated` `SELECT` on `public.users` succeeds with **zero `42P17` recursion**, and `PATCH` of `is_admin`/`tenant_id` is rejected.
     - Confirm `get_service_db_client()` (`sb_secret_...`) succeeds against PostgREST and all 8 ingestion/worker RPCs.
     - Confirm `api_keys` same-tenant trigger rejects cross-tenant `user_id` (`23514`).
     - Confirm `auth.users` signup trigger provisions `tenants` + `users` cleanly for a live test user.
- **Acceptance Criteria:** 100% of live schema, RLS, privilege, trigger, and `sb_secret_...` checks pass on `zoyozvgeipxawsoeycob`.
- **Approval Gate 1D:** Review live DB verification results before updating frontend config in 1E.

#### Checkpoint 1E — Frontend Configuration & End-to-End Signup Verification
- **Scope:**
  1. Update `frontend/.env.local` (`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`) to `zoyozvgeipxawsoeycob`.
  2. Fix `frontend/src/layouts/AppLayout.tsx` and `frontend/src/pages/BetaDashboard.tsx` to use `services/api.ts` (Supabase session JWT + `VITE_API_BASE_URL`) instead of `localStorage.getItem("access_token")` and hardcoded `127.0.0.1:8000`.
  3. Run `npm run build` (`tsc -b && vite build`) in `frontend/`.
  4. Verify live signup + login + `GET /api/v2/profile` (`200 OK`, auto-provisioned `tenant_id`, `is_admin: true`) + invalid JWT rejection (`401`).
- **Acceptance Criteria:** Clean frontend TypeScript/Vite build; real signup against `zoyozvgeipxawsoeycob` succeeds end-to-end against backend; invalid JWT returns `401`.
- **Approval Gate 1E (Phase 1 Sign-Off):** Authorize transition to Phase 2.

---

### Phase 2 — Event & Integration Infrastructure (Rerir-Owned, Zero Extra Infra)
**Goal:** Build Rerir's durable Supabase-backed event ingestion queue, canonical `RerirEvent` model, Gmail/Calendar normalizers, and lease-fenced Python worker engine—with **no n8n, Redis, or Kafka**.

**Key Deliverables:**
1. **Canonical `RerirEvent` Envelope (`backend/events/envelope.py`):**
   - Strongly typed Pydantic v2 model: `source` (`gmail`, `google_calendar`, `webapp`, `meet_extension`, `api_webhook`), `event_type` (`email.message.received`, `calendar.event.upserted`, `note.captured`, `meeting.transcript.captured`), `external_id`, `idempotency_key`, `occurred_at` (timezone-aware UTC), `schema_version="1.0"`, `producer` (provider/sync-job metadata), `payload` (structured typed union per source).
2. **Event Normalizers (`backend/events/normalizers.py`):**
   - Reuse and extend `backend/adapters/gmail.py` and `backend/adapters/calendar.py` to normalize real Google Gmail API message/thread objects (headers `From`/`To`/`Cc`/`Subject`/`Date`, decoded MIME plain/HTML-stripped body, thread ID, message ID, labels, snippet) and real Google Calendar API v3 event objects (`id`, `summary`, `description`, `organizer`, `attendees`, `start`/`end`, `hangoutLink`, `status`) into both `RerirEvent` and `CaptureRequest`.
   - Ignore noise/system emails deterministically (e.g., `CATEGORY_PROMOTIONS`, `CATEGORY_SOCIAL`, `List-Unsubscribe` bulk blasts if desired—configurable filter rules, never silently losing genuine human emails).
3. **Ingestion & Admin Replay API (`backend/api/v2/ingest.py`):**
   - `POST /api/v2/ingest/events`: Accepts `RerirEvent`, authenticates via `require_api_scope("ingest:write")` or authenticated user JWT, calls `ingest_incoming_event` RPC via `get_service_db_client()`. Returns `202 Accepted` (new), `200 OK` (clean duplicate), or `409 Conflict` (conflicting `idempotency_key` vs `(source, external_id)`).
   - `GET /api/v2/ingest/events` (admin-only sanitized summary DTOs: never exposes `raw_payload`, `producer`, or `lease_token`).
   - `POST /api/v2/ingest/events/{event_id}/replay` (`Depends(require_admin)`, calls `admin_replay_dead_letter_event` RPC).
4. **Lease-Fenced Worker Engine (`backend/workers/event_worker.py` + `backend/workers/__init__.py`):**
   - Standalone runnable asyncio worker (`python -m backend.workers.runner`) polling `claim_due_incoming_events(worker_id, batch_size, lease_seconds=120)`.
   - Background heartbeat task per claimed event renewing lease every `30s` via `renew_incoming_event_lease`; if renewal returns `False`, cancels local processing task and marks event fenced.
   - Exponential backoff retries (`30s`, `120s`, `600s`, `1800s`, max 5 attempts) transitioning to `dead_letter` via fenced `fail_incoming_event`.
   - Fix `backend/api/health.py` to report real Postgres (`service_role` lightweight query), Qdrant, Gemini key presence, queue depth/stale-lease count, and OAuth config status.

---

### Phase 3 — AI Capture Pipeline Integration
**Goal:** Connect the durable `incoming_events` worker cleanly to Rerir's frozen `capture_v3.2` AI Capture engine with durable extraction checkpointing, deterministic proposal persistence, and reliable commit/undo flows.

**Key Deliverables:**
1. **Shared Extraction Core (`backend/ai/capture_pipeline.py`):**
   - Extract reusable core from `backend/api/v2/capture.py` so both interactive `POST /api/v2/capture` (synchronous user note capture) and asynchronous worker processing of `incoming_events` use the **exact same** `backend/ai/prompt_builder.py` (`v3.2` enforced in `private_alpha`/`production`) and `capture_v3.2.json` schema.
   - **Never modify `capture_v3.2.json`, `v3.1_dataset.json`, scorers, or `results/`.**
2. **Fenced Worker Execution Steps (`backend/workers/event_worker.py`):**
   - **Step 1:** Call `ensure_incoming_event_capture(event_id, lease_token, input_type, source, raw_content, metadata)` -> atomically creates/links one `capture_events` row (`idempotency_key = 'incoming_event:' || event_id`).
   - **Step 2:** If `event.raw_extraction` is `None`: fetch tenant contacts (via `get_service_db_client()` scoped strictly to `event.tenant_id`), build `v3.2` prompt, call `gemini_model.generate_content_async(prompt, generation_config=..., request_options=RequestOptions(timeout=60.0, retry=NO_SDK_RETRY))`, parse JSON, and immediately checkpoint via `record_incoming_event_extraction(event_id, lease_token, ai_data)`. If `False` (lease lost), abort immediately.
   - **Step 3:** Resolve contact candidate deterministically (see Phase 4 resolver), compute token usage & cost, and call `complete_incoming_event_with_proposals(event_id, lease_token, resolved_contact_id, resolved_contact_name, tokens_used, llm_cost, proposals_json)`. Uses `proposal_index` ordinal upsert so retries never duplicate proposals, never alter existing `proposal_id`s, never cascade-delete `capture_feedback`, and never overwrite user-decided proposals.
3. **Capture, Commit & Undo Hardening (`backend/api/v2/capture.py`):**
   - Route `capture_proposals` `INSERT` (`process_capture`), `capture_proposals` `UPDATE` (`commit_capture`, `undo_capture`), and `ai_audit_logs` `INSERT` (`commit_capture`, `undo_capture`) through `get_service_db_client()` strictly **after** verifying `auth_tenant_id` / `auth_user_id` from the authenticated JWT/API key (matching Migration `0008`'s `SELECT`-only `authenticated` privileges on `capture_proposals` and `ai_audit_logs`).
   - Fix `GET /api/v2/capture/feed` to strictly scope by `db.auth_tenant_id`, exclude `status = 'superseded'` proposals by default, and support filtering (`status=proposals_ready`, pagination).
   - Fix `commit_capture`:
     - Pre-validate all requested `proposal_id`s **before any Postgres or Qdrant side effects**: immediately return `HTTP 409 Conflict` if any targeted proposal is `'superseded'`, `'rejected'`, or `'undone'`.
     - Guard proposal `UPDATE`s conditionally with `.in_("status", ["pending", "failed"]).eq("tenant_id", tenant_id)` (checking updated row count == 1) to close any concurrent worker-supersede TOCTOU race.
     - Populate `deals.capture_event_id = capture_event_id` on `create_deal` so `undo_capture` soft-deletes created deals cleanly.
     - Persist `interactions.type` accurately (`email`, `meeting`, `call`, `message`, `note`) based on `capture_events.input_type` rather than hardcoding `"note"`.
     - Replace unsafe `asyncio.create_task()` in `EventDispatcher.publish()` (`backend/events/dispatcher.py`) with FastAPI `background_tasks.add_task(...)` or event-loop-safe dispatch so post-commit relationship updates actually run.
     - Keep `commit_capture` strictly idempotent on partial failures and retries (skipping already-accepted proposals with `committed_entity_id`).
   - Fix `undo_capture` to transition committed `capture_proposals` rows to `'undone'` and write `ai_audit_logs` via `get_service_db_client()`.
   - Fix `backend/api/v2/admin.py` to count `proposal_status IN ('accepted', 'edited', 'auto_accepted')` instead of invalid `'committed'`.
4. **Frontend Review Inbox Surface:**
   - Mount `InboxFeed.tsx` / Proposal Review queue prominently (on `/` Priority Board and `/inbox` or `/capture` review tab) so background-synced Gmail and Calendar proposals are immediately visible for one-click Approve, Edit, Reject, and Undo.

---

### Phase 4 — Relationship Intelligence Core
**Goal:** Deliver genuine relationship intelligence—deterministic contact & company entity resolution, unified Postgres-backed relationship timelines, tenant-isolated Qdrant semantic memory & retrieval, structured relationship context, and working frontend workspace pages.

**Key Deliverables:**
1. **Deterministic Contact & Company Entity Resolution (`backend/services/entity_resolver.py`):**
   - Resolve contacts in strict precedence order within `tenant_id`:
     1. Exact case-insensitive `email` match (`contacts.email`).
     2. Exact case-insensitive `canonical_name` match (`contacts.canonical_name`).
     3. High-confidence fuzzy match / alias match via Postgres `pg_trgm` (`idx_contacts_canonical_name_trgm`) surfaced as merge candidate (never silently auto-merging ambiguous names—preserving v3.2's 0-wrong-merge invariant!).
   - Resolve & link companies automatically from corporate email domains (excluding freemail domains like `gmail.com`, `outlook.com`, `yahoo.com`, `icloud.com`) or explicit AI-extracted company name: upsert `public.companies (tenant_id, name, domain)` and attach `contacts.company_id`.
   - Update `contacts.last_interaction_at` whenever an interaction/email/meeting is committed.
2. **Unified Structured Timeline & Relationship Memory API (`backend/api/v2/relationships.py`):**
   - Replace legacy Qdrant-only reads with Postgres-first, tenant-scoped endpoints:
     - `GET /api/v2/relationships/{contact_id_or_name}/workspace`: Returns contact metadata + linked company + open/completed followups (`followups` table) + deals (`deals` table) + structured relationship context (`relationship_contexts` table) + counts.
     - `GET /api/v2/relationships/{contact_id_or_name}/timeline`: Chronological unified timeline from Postgres `interactions` (emails, meetings, notes, calls), `followups`, and `capture_events` with timestamps, sources, and provenance.
     - `GET /api/v2/relationships/{contact_id_or_name}/context` & `PUT .../context`: Reads/updates structured relationship memory (`health`, `champion`, `decision_maker`, `known_risks`, `known_opportunities`, `strategic_notes`, `next_steps`, `relationship_score`).
     - `GET /api/v2/search?q=...&contact_id=...&category=...`: **Authenticated, strictly `tenant_id`-filtered** Qdrant semantic vector retrieval (`BAAI/bge-small-en-v1.5`) hydrated with Postgres contact/interaction metadata so users can search and retrieve relationship context accurately (Step 8 of Private Alpha!).
     - `POST /api/v2/relationships/{contact_id_or_name}/insights/refresh`: On-demand & post-commit Gemini synthesis of relationship summary, risks, opportunities, and next action persisted to `public.relationship_contexts` (and indexed into Qdrant with mandatory `tenant_id`!).
     - `GET /api/v2/priority-board`: Server-computed priority board backed by Postgres (`contacts`, `companies`, `followups`, `deals`, `capture_events`/`capture_proposals` pending review) so `PriorityBoard.tsx` stops calling broken legacy V1 endpoints.
3. **Lock Down / Retire Unauthenticated Legacy V1 Endpoints in `main.py`:**
   - Gate all remaining used endpoints in `main.py` behind `Depends(get_db)` + strict `tenant_id` filtering (or proxy them cleanly to V2 Postgres repositories).
   - Remove unauthenticated `/test-gemini` and mock `/calendar/*` routes (or gate behind auth + feature flag).
   - Fix `generate_and_cache_intelligence(contact_name, tenant_id)` to require `tenant_id` on every Qdrant scroll/upsert and write structured output to `public.relationship_contexts`.
   - Implement real `main.update_relationship_context(contact_id, tenant_id)` (triggered post-commit via FastAPI `BackgroundTasks` or worker).
4. **Frontend Contract Reconciliation:**
   - Update `frontend/src/services/contacts.ts` and `People.tsx` to map `canonical_name` consistently (no `c.name` crash) and display linked company name + last interaction timestamp.
   - Update `frontend/src/services/workspace.ts` and `RelationshipWorkspace.tsx` to call the real V2 relationship workspace, timeline, context, and semantic search endpoints (fixing the 404 `Promise.all` failure).
   - Update `frontend/src/services/priorityBoard.ts` and `PriorityBoard.tsx` to consume `GET /api/v2/priority-board` and `GET /api/v2/profile`, and add a working global Semantic Relationship Search bar (Cmd+K search mode or header search) calling `GET /api/v2/search`.

---

### Phase 5 — Real External Integrations (Native Google OAuth, Gmail & Calendar)
**Goal:** Replace all mocked Google/Calendar/Sync code with production-grade, Rerir-owned Google OAuth 2.0, Gmail incremental synchronization, and Google Calendar incremental synchronization.

**Key Deliverables:**
1. **Google OAuth 2.0 Service (`backend/integrations/google_oauth.py`):**
   - Uses `httpx` directly against Google's official OAuth2 endpoints (`https://accounts.google.com/o/oauth2/v2/auth`, `https://oauth2.googleapis.com/token`, `https://oauth2.googleapis.com/revoke`, `https://www.googleapis.com/oauth2/v2/userinfo`) — zero extra packages required!
   - Requests least-privilege scopes:
     - `openid email profile`
     - `https://www.googleapis.com/auth/gmail.readonly`
     - `https://www.googleapis.com/auth/calendar.readonly`
   - Cryptographically signed CSRF `state` token (HMAC-SHA256 bound to `tenant_id`, `user_id`, expiry, nonce) verified on callback.
   - Requests `access_type=offline&prompt=consent` to guarantee refresh token issuance.
   - Encrypts `access_token` and `refresh_token` via `backend/crypto.py` (`encrypt_token`) and upserts `public.integration_connections` exclusively through `get_service_db_client()`.
   - Automatic token refresh helper (`get_valid_google_access_token(tenant_id, provider)`) with proactive 5-minute refresh buffer, persisting rotated tokens encrypted in Postgres, and cleanly marking connection `status='reauth_required'` on `invalid_grant` revocation errors.
   - Real revocation on disconnect (`POST https://oauth2.googleapis.com/revoke`) + row status/deletion via `get_service_db_client()`.
2. **Gmail Initial & Incremental Sync Connector (`backend/integrations/gmail_sync.py`):**
   - **Initial Sync:** Fetches recent messages from the last `N` days (default 14 days, capped e.g. 50 threads for Private Alpha cost control) via Gmail API `users.messages.list` + `users.messages.get(format='full')`, records current `historyId` in `integration_connections.sync_cursor`.
   - **Incremental Sync:** Uses `users.history.list(startHistoryId=sync_cursor, historyTypes=['messageAdded'])`; if Google returns `404` (expired `historyId`), gracefully falls back to windowed resync and resets `sync_cursor`.
   - Normalizes each message into `RerirEvent` (`source="gmail"`, `external_id=f"gmail_msg:{msg_id}"`, `idempotency_key=f"gmail:{account_email}:{msg_id}"`) and enqueues via `ingest_incoming_event` RPC!
   - Tracks progress and errors in `public.sync_jobs` (`pending` -> `processing` -> `completed`/`failed`) and updates `integration_connections.last_synced_at`.
3. **Google Calendar Initial & Incremental Sync Connector (`backend/integrations/calendar_sync.py`):**
   - **Initial Sync:** Fetches events from `now - 14d` to `now + 30d` via Calendar API v3 `events.list(calendarId='primary', singleEvents=True)` and stores `nextSyncToken` in `integration_connections.sync_cursor`.
   - **Incremental Sync:** Calls `events.list(calendarId='primary', syncToken=sync_cursor)`; if Google returns `410 Gone` (expired `syncToken`), clears cursor and performs clean windowed resync.
   - Filters out solo/empty block events without external attendees or meaningful notes (configurable); normalizes meetings with external participants into `RerirEvent` (`source="google_calendar"`, `external_id=f"gcal_evt:{evt_id}:{updated_ts}"` or stable `gcal_evt:{evt_id}`).
   - Enqueues via `ingest_incoming_event` RPC and tracks status in `public.sync_jobs`.
4. **Scheduled Periodic Sync Worker (`backend/workers/sync_scheduler.py`):**
   - Runs alongside the event worker inside the same lightweight Python worker process (`python -m backend.workers.runner`), polling active `integration_connections` every 5 minutes (plus on-demand manual "Sync Now" triggers from `POST /api/v2/integrations/google/sync`)—eliminating any need for Pub/Sub webhooks during Private Alpha while keeping a clean recovery path for push notifications in Phase 7.
5. **Integrations API & Frontend Wiring (`backend/api/v2/integrations.py`, `frontend/src/pages/Integrations.tsx`, `Onboarding.tsx`):**
   - Remove all broken `main.INTEGRATION_COLLECTION` / `SYNC_HISTORY_COLLECTION` / `EXTERNAL_EVENTS_COLLECTION` Qdrant references and replace them with `public.integration_connections` + `public.sync_jobs`!
   - Endpoints:
     - `GET /api/v2/integrations/status` (reads safe metadata from `integration_connections` + latest `sync_jobs`)
     - `POST /api/v2/integrations/google/connect` (returns signed Google OAuth consent `auth_url`)
     - `GET /api/v2/integrations/google/callback` (verifies `state`, exchanges `code`, encrypts & saves tokens, queues initial sync job, redirects to frontend `/settings?google=connected` or `/onboarding?google=connected`)
     - `POST /api/v2/integrations/google/sync` (triggers Gmail + Calendar sync job into `sync_jobs`)
     - `POST /api/v2/integrations/disconnect/{provider}` (revokes token with Google + deletes/deactivates `integration_connections` via `service_role`)
     - `GET /api/v2/integrations/sync-jobs` (returns tenant-scoped sync job status & health)
   - Re-enable real "Connect Google (Gmail & Calendar)" buttons in `Integrations.tsx` and `Onboarding.tsx`, displaying live connection status, account email, last sync time, sync job progress, and error/re-auth prompts.

---

### Phase 6 — End-to-End Private Alpha Verification
**Goal:** Execute and verify the complete 8-step user journey with a **real test Google account**, real Supabase auth, real Gmail/Calendar messages, real Gemini v3.2 extraction, real proposal review, and real semantic context retrieval.

**Required E2E Demonstration Steps:**
1. **Sign Up:** New user registers via `/login` (`supabase.auth.signUp`); verify `public.tenants` and `public.users` are provisioned automatically and `/profile` succeeds with `200 OK`.
2. **Connect Gmail & Google Calendar:** User clicks "Connect Google" in Onboarding/Settings, completes Google OAuth consent screen, callback encrypts tokens (`access_token_enc`, `refresh_token_enc`) in `integration_connections`, and UI shows Connected with real email.
3. **Ingest Real Interactions:** Sync worker fetches real recent Gmail threads and Google Calendar meetings, enqueues `incoming_events`, and `sync_jobs` completes without errors. Verify duplicate sync run creates **0** duplicate `incoming_events` or `capture_events`.
4. **Contact & Entity Resolution:** Worker executes `capture_v3.2`, resolves contacts by email/name, links companies by corporate domain, and creates `capture_events` (`proposals_ready`) + `capture_proposals`.
5. **Meaningful AI Proposals:** Frontend displays real proposals extracted from actual emails/meetings (memories, follow-ups, contacts, deals, signals) with confidence scores and quoted source context.
6. **Approve / Edit / Reject Proposals:** User accepts, edits, and rejects proposals in the UI (and tests Undo on one event). Verify `contacts`, `companies`, `interactions`, `followups`, `deals`, `ai_audit_logs`, and Qdrant vectors update accurately.
7. **Updated Timelines & Memories:** User opens `/people` and `/people/{contact}` (`RelationshipWorkspace`); verify unified chronological timeline, structured relationship context, commitments, and company linkage render cleanly with zero 404s.
8. **Retrieve Relationship Context Later:** User queries semantic search (`GET /api/v2/search`) with a natural-language question about an earlier email/meeting topic (not exact keywords) and retrieves the exact relevant interaction and contact context, strictly isolated to their tenant.

---

### Phase 7 — Refinement & Secondary Features (Post-Alpha Only)
Only after Phase 6 passes 100%:
- UI polish, keyboard shortcuts, empty/loading/error state refinement, Activity Log & Preferences tabs in `Settings.tsx`.
- Gmail Watch / Google Calendar Push Notifications (webhook receiver feeding the existing `incoming_events` queue) for sub-minute latency.
- Automated AI cost dashboards & `BetaDashboard.tsx` enhancements, Sentry/PostHog observability wiring.
- Performance optimization (contact caching, batch Qdrant upserts, connection pooling).
- Archive/remove unused `backend/n8n_workflows/`, unused `redis` package from `requirements.txt`, and deprecated legacy V1 endpoints in `main.py`.
- Additional integrations (Slack, Microsoft 365, Chrome Meet Extension v2 auth upgrade).

---

## 8. Exact Files and Modules Expected to Change by Phase

| Phase | Files to Create | Existing Files to Modify |
|---|---|---|
| **Phase 1** | `backend/database/migrations/0008_security_and_event_ingestion.sql`<br>`backend/api/v2/profile.py`<br>`scripts/bootstrap_private_alpha.py`<br>`tests/test_phase1_security_and_auth.py` | `backend/database/combined_migrations.sql`<br>`backend/database/connection.py`<br>`backend/api/deps.py`<br>`backend/crypto.py`<br>`backend/repositories/base.py`, `companies.py`, `users.py`, `deals.py`, `followups.py`, `interactions.py`<br>`main.py` (mount profile router)<br>`frontend/.env.local`<br>`frontend/src/layouts/AppLayout.tsx`<br>`frontend/src/pages/BetaDashboard.tsx`<br>`.gitignore` (untrack `test_token.txt`) |
| **Phase 2** | `backend/events/envelope.py`<br>`backend/events/normalizers.py`<br>`backend/workers/__init__.py` (or keep `backend/workers.py` + `backend/worker_runner.py`)<br>`tests/test_phase2_ingestion_and_worker.py` | `backend/api/v2/ingest.py`<br>`backend/adapters/gmail.py`<br>`backend/adapters/calendar.py`<br>`backend/workers.py`<br>`backend/api/health.py` |
| **Phase 3** | `backend/ai/capture_pipeline.py`<br>`tests/test_phase3_capture_pipeline.py` | `backend/api/v2/capture.py`<br>`backend/api/v2/admin.py`<br>`backend/events/dispatcher.py`<br>`backend/workers.py`<br>`tests/test_private_alpha_bridge.py` (update API-key hash mocks)<br>`frontend/src/routes/AppRoutes.tsx` / `PriorityBoard.tsx` (surface review feed) |
| **Phase 4** | `backend/services/entity_resolver.py`<br>`backend/services/relationship_intelligence.py`<br>`backend/api/v2/relationships.py`<br>`tests/test_phase4_relationship_intelligence.py` | `main.py` (mount relationships router; gate/fix V1 endpoints; fix `update_relationship_context` & `generate_and_cache_intelligence` tenant scoping)<br>`backend/events/handlers/relationship.py`<br>`frontend/src/services/contacts.ts`<br>`frontend/src/services/workspace.ts`<br>`frontend/src/services/priorityBoard.ts`<br>`frontend/src/pages/People.tsx`<br>`frontend/src/pages/PriorityBoard.tsx`<br>`frontend/src/pages/RelationshipWorkspace.tsx` |
| **Phase 5** | `backend/integrations/__init__.py`<br>`backend/integrations/google_oauth.py`<br>`backend/integrations/gmail_sync.py`<br>`backend/integrations/calendar_sync.py`<br>`tests/test_phase5_google_integrations.py` | `backend/api/v2/integrations.py`<br>`backend/workers.py`<br>`backend/api/health.py`<br>`frontend/src/services/integrations.ts`<br>`frontend/src/pages/Integrations.tsx`<br>`frontend/src/pages/Onboarding.tsx` |
| **Phase 6** | `tests/test_phase6_e2e_private_alpha.py`<br>`docs/PRIVATE_ALPHA_VERIFICATION_REPORT.md` | Only targeted bugfixes discovered during live E2E verification |
| **Phase 7** | Post-alpha features as prioritized | `requirements.txt`, `main.py` (legacy V1 removal), `frontend/src/pages/Settings.tsx` |

> **Strict Preservation Guarantee Across All Phases:** Zero edits to `0001`–`0007` migration files, `backend/ai/prompts/capture_v3.2.json`, `tests/data/v3.1/v3.1_dataset.json`, `scripts/run_ai_evals.py`, `results/`, or `job-tracker-ext/`.

---

## 9. Database Migration Requirements and Execution Order

### 9.1 Execution Order on Clean Supabase Project (`zoyozvgeipxawsoeycob`)
Migrations `0001`–`0007` remain unmodified and execute in exact numerical order, followed by `0008`:

1. `0001_initial_schema_up.sql` — `uuid-ossp`, core enums, `tenants`, `users`, `companies`, `contacts`, `deals`, `followups`, `interactions` + RLS.
2. `0002_indexes_and_constraints_up.sql` — `pg_trgm`, unique tenant indexes on `contacts`/`companies`, FK indexes.
3. `0003_capture_engine_up.sql` — capture/proposal enums, `capture_events`, `capture_proposals`, `capture_event_id` on `interactions`/`followups` + RLS.
4. `0004_production_hardening.sql` — `api_keys`, `background_jobs`, `integration_connections`, `feature_flags`.
5. `0005_token_encryption.sql` — `access_token_enc`/`refresh_token_enc`/`encryption_key_id` on `integration_connections`, `audit_logs`, `rate_limit_overrides`.
6. `0006_trust_sprint.sql` — soft-delete columns on `contacts`/`deals`/`followups`/`interactions`, `capture_proposals` trust columns, `capture_feedback`, `ai_audit_logs` + RLS.
7. `0007_beta_operations.sql` — `users.is_admin`, `sync_job_status`, `sync_jobs` + trigger + RLS.
8. **`0008_security_and_event_ingestion.sql` (NEW in Checkpoint 1C)** — Complete additive closure verified for a genuinely empty Supabase project:
   - **Shared Helpers (`SECURITY DEFINER` Safe):**
     - `public.get_auth_tenant_id()` (`LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public`; `REVOKE ALL FROM PUBLIC, anon`; `GRANT EXECUTE TO authenticated, service_role, postgres`).
     - `public.update_updated_at_column()` (`LANGUAGE plpgsql SET search_path = pg_catalog, public`).
     - Note: No `pgcrypto` schema dependency — SHA-256 backfill uses native `pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(key, 'UTF8')), 'hex')` and UUIDs use native `pg_catalog.gen_random_uuid()`.
   - **Enum Alignment (Transaction-Safe):**
     - `ALTER TYPE public.proposal_type ADD VALUE IF NOT EXISTS 'merge_contact';`
     - `ALTER TYPE public.proposal_status ADD VALUE IF NOT EXISTS 'failed';`
     - `ALTER TYPE public.proposal_status ADD VALUE IF NOT EXISTS 'undone';`
     - `ALTER TYPE public.proposal_status ADD VALUE IF NOT EXISTS 'superseded';`
     - Executed outside `BEGIN; ... COMMIT;` before transactional DDL/RPC creation so `55P04` cannot occur on any Postgres version.
   - **Fix `0001` `users` RLS Recursion (`42P17`) & Self-Escalation Vulnerability:**
     - Add `users.has_completed_onboarding BOOLEAN NOT NULL DEFAULT FALSE`.
     - Drop recursive `"Users can view users in own tenant"` and permissive `"Users can update own profile"` on `public.users`.
     - Recreate `SELECT` policy (`TO authenticated USING (id = auth.uid() OR tenant_id = public.get_auth_tenant_id())`).
     - `REVOKE UPDATE ON TABLE public.users FROM authenticated;` -> `GRANT UPDATE (display_name, has_completed_onboarding) ON TABLE public.users TO authenticated;` (`updated_at` managed solely by `update_users_modtime` trigger) + `FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid())` + `BEFORE UPDATE` immutability trigger rejecting non-privileged changes to `id`, `tenant_id`, `email`, `role`, `is_admin`, or `created_at`.
     - Recreate tenant RLS policies across `tenants`, `companies`, `contacts`, `deals`, `followups`, `interactions`, `capture_events`, `capture_feedback`, `sync_jobs` using `public.get_auth_tenant_id()` (`TO authenticated`) with explicit `WITH CHECK (tenant_id = public.get_auth_tenant_id())`, plus `NOT NULL` enforcement on `background_jobs.tenant_id`, `capture_feedback.(tenant_id, capture_proposal_id)`, `ai_audit_logs.tenant_id`, and `sync_jobs.tenant_id`.
     - Lock `public.capture_proposals` with `FORCE ROW LEVEL SECURITY`: **`service_role`-only writes** (`REVOKE INSERT, UPDATE, DELETE` from `authenticated`), tenant-scoped read-only `SELECT` for `authenticated`, plus defense-in-depth `BEFORE UPDATE` trigger `enforce_capture_proposal_transitions()` blocking provenance tampering, any non-privileged transition out of `'superseded'`, system-only statuses, illegal terminal transitions, and direct `service_role` transitions out of `'superseded'` to anything other than `'pending'` (preserving worker retry recovery).
     - Lock `public.ai_audit_logs` with `FORCE ROW LEVEL SECURITY`: **`service_role`-only writes** (`REVOKE INSERT, UPDATE, DELETE` from `authenticated`) and tenant-scoped read-only `SELECT` for `authenticated`.
   - **Automatic Signup Provisioning (`auth.users` Trigger):**
     - `public.handle_new_auth_user()` (`SECURITY DEFINER SET search_path = pg_catalog, public`, `REVOKE ALL FROM PUBLIC, anon, authenticated`) attached as `AFTER INSERT ON auth.users`.
     - Creates a new `public.tenants` row and inserts `public.users(id, tenant_id, email, display_name, role, is_admin)` with `COALESCE(NEW.email, NEW.id::text || '@placeholder.local')`, sanitized `LEFT(display_name, 120)`, `role = 'admin'`, `is_admin = TRUE`, `ON CONFLICT (id) DO NOTHING`, deleting the temporary `v_tenant_id` if `NOT FOUND` so duplicate/raced signups never orphan tenants. **Never trusts `raw_user_meta_data` for `tenant_id`, `role`, or `is_admin`.**
   - **Capture, Undo & Relationship Context Alignment:**
     - `capture_events`: `ALTER COLUMN user_id DROP NOT NULL`, add `idempotency_key TEXT`, `tokens_used INTEGER DEFAULT 0`, `llm_cost NUMERIC(10,6) DEFAULT 0.0`, `updated_at TIMESTAMPTZ DEFAULT NOW()`, partial unique index `uq_capture_events_tenant_idempotency (tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL`.
     - `capture_proposals`: add `proposal_index INTEGER`, partial unique index `uq_capture_proposals_event_ordinal (capture_event_id, proposal_index) WHERE proposal_index IS NOT NULL`.
     - `deals`: add `capture_event_id UUID REFERENCES public.capture_events(id)` (fixes `undo_capture`).
     - `public.relationship_contexts`: durable per-contact structured memory & AI insights (`contact_id UNIQUE REFERENCES contacts(id) ON DELETE CASCADE`, `tenant_id NOT NULL`, `health`, `relationship_score`, `trend`, `champion`, `decision_maker`, `known_risks`, `known_opportunities`, `strategic_notes`, `next_steps`, `workspace_summary`, `lead_intelligence JSONB`, `email_draft`, `created_at`, `updated_at`) with tenant RLS (`public.get_auth_tenant_id()`).
   - **Full Lockdown of All 6 Unprotected `0004`/`0005` Tables (`FORCE ROW LEVEL SECURITY` + Explicit `REVOKE ALL`):**
     - `api_keys`: add `user_id` (nullable FK + `enforce_api_key_user_same_tenant()` trigger raising `23514`), `name`, `key_hash` (`NOT NULL UNIQUE`, `CHECK (key_hash ~ '^[0-9a-f]{64}$')`), `key_prefix`, `scopes TEXT[]`, `is_active`, `expires_at`, `last_used_at`, `updated_at`; backfill with `pg_catalog.sha256` if `key` column exists; drop `key`; `service_role, postgres` only.
     - `integration_connections`: drop plaintext `access_token`/`refresh_token`; add `user_id`, `account_email`, `scopes TEXT[]`, `token_expires_at`, `sync_cursor TEXT`, `sync_cursors JSONB NOT NULL DEFAULT '{}'::jsonb`, `last_synced_at`, `UNIQUE (tenant_id, provider)`; `authenticated` gets **column-level `SELECT` only** on safe metadata (`id, tenant_id, user_id, provider, mode, status, account_email, scopes, token_expires_at, last_synced_at, created_at, updated_at` — excluding `access_token_enc`, `refresh_token_enc`, `encryption_key_id`, `sync_cursor`, `sync_cursors`); `service_role, postgres` get `ALL`.
     - `audit_logs`: `FORCE RLS`, `service_role, postgres` only.
     - `rate_limit_overrides`: `FORCE RLS`, `service_role, postgres` only.
     - `background_jobs`: `FORCE RLS`, `authenticated` `SELECT` only (own tenant via `get_auth_tenant_id()`); `service_role, postgres` `ALL`.
     - `feature_flags`: `FORCE RLS`, `authenticated` `SELECT` only (`USING (TRUE)`); `service_role, postgres` `ALL`.
   - **`incoming_events` Queue Table (`service_role, postgres` Only):**
     - Dual unique constraints `(tenant_id, idempotency_key)` and `(tenant_id, source, external_id)`, lease columns (`worker_id`, `lease_token`, `lease_expires_at`), `raw_extraction JSONB`, `capture_event_id`, `FORCE ROW LEVEL SECURITY`, zero `anon`/`authenticated`/`public` privileges.
   - **8 Lease-Fenced `SECURITY DEFINER` RPCs (`SET search_path = pg_catalog, public`, `REVOKE ALL FROM PUBLIC, anon, authenticated`, `GRANT EXECUTE TO service_role, postgres`):**
     1. `ingest_incoming_event(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, JSONB, JSONB, INTEGER)` — **Ordered dual 64-bit `hashtextextended` advisory locks** (`min(lock_idem, lock_ext)` then `max(lock_idem, lock_ext)`) covering BOTH unique constraints deadlock-free + separate lookups + `23505` conflict error when keys diverge + defensive `EXCEPTION WHEN unique_violation` re-check.
     2. `claim_due_incoming_events(TEXT, INTEGER, INTEGER)` — Uses CTE `FOR UPDATE SKIP LOCKED` both to transition expired `attempts >= max_attempts` rows to `dead_letter` and to claim eligible rows with fresh `pg_catalog.gen_random_uuid()` `lease_token`.
     3. `renew_incoming_event_lease(UUID, UUID, INTEGER)` — Enforces `status = 'processing' AND lease_token = p_lease_token AND lease_expires_at > NOW()`.
     4. `ensure_incoming_event_capture(UUID, UUID, TEXT, TEXT, TEXT, JSONB)` — Enforces unexpired lease (`FOR UPDATE`), atomically upserts/links single `capture_events` row (`idempotency_key = 'incoming_event:' || id`).
     5. `record_incoming_event_extraction(UUID, UUID, JSONB)` — Enforces unexpired lease, durably checkpoints `raw_extraction`.
     6. `complete_incoming_event_with_proposals(UUID, UUID, UUID, TEXT, INTEGER, NUMERIC, JSONB)` — Enforces unexpired lease (`FOR UPDATE`), upserts proposals by `(capture_event_id, proposal_index) WHERE proposal_index IS NOT NULL DO UPDATE ... WHERE public.capture_proposals.status = 'pending'::public.proposal_status` (preserving UUIDs, `capture_feedback` FK rows, and user decisions), updates `capture_events` (`status = 'proposals_ready'` only if not already decided), marks `incoming_events.status = 'completed'`.
     7. `fail_incoming_event(UUID, UUID, TEXT, INTEGER)` — Enforces unexpired lease (`AND lease_expires_at > NOW()`), returns new status (`'failed'`, `'dead_letter'`, or `NULL` if fenced).
     8. `admin_replay_dead_letter_event(UUID, UUID, UUID, TEXT)` — Verifies `users.is_admin = TRUE AND tenant_id = p_tenant_id` in SQL (`42501`), replays only `dead_letter` rows, writes immutable `audit_logs(entity_id = p_event_id::text, details = jsonb_build_object(...))`.

### 9.2 Migration `0008` Pre-Execution Audit Checklist (Static Verification Status)

| Audit Dimension | Verified Design Invariant | Status |
|---|---|---|
| **Clean Supabase Compatibility** | `0001`–`0007` untouched; `0008` avoids `pgcrypto` schema assumptions (`pg_catalog.sha256` & `gen_random_uuid()`); `ALTER TYPE` isolated from DML; `users` `42P17` recursion replaced before first authenticated query. | **VERIFIED STATICALLY** (Live execution gated on 1D) |
| **Dual-Constraint Advisory Lock Coverage** | Separate 64-bit `hashtextextended` locks for `idem` and `(source, external_id)` acquired in ascending numeric order -> serializes partial-key races with zero deadlock cycle. | **VERIFIED STATICALLY** |
| **Worker Lease Fencing** | All 5 worker transition RPCs (`renew`, `ensure_capture`, `record_extraction`, `complete`, `fail`) enforce `status = 'processing' AND lease_token = p_lease_token AND lease_expires_at > NOW()`. | **VERIFIED STATICALLY** |
| **Proposal & Audit Preservation** | Zero `DELETE` on `capture_proposals`; ordinal `proposal_index` upsert preserves UUIDs, `capture_feedback` rows, and accepted/rejected decisions while transitioning trailing pending rows (`proposal_index > new_count`) to `'superseded'`; `ai_audit_logs` & `audit_logs` enforce `service_role`-only writes (`authenticated` read-only `SELECT` on `ai_audit_logs`, zero access on `audit_logs`). | **STATICALLY REVIEWED** (Real PostgreSQL execution NOT yet verified — requires disposable local Postgres or Checkpoint 1D) |
| **`SECURITY DEFINER` Safety** | Every `SECURITY DEFINER` function pins `SET search_path = pg_catalog, public`, revokes `PUBLIC`/`anon`/`authenticated` (except `get_auth_tenant_id` granted to `authenticated`), and matches exact parameter signatures in `REVOKE`/`GRANT`. | **VERIFIED STATICALLY** |

---

## 10. API Contracts and Event-Flow Requirements

### 10.1 Canonical `RerirEvent` Contract
```json
{
  "schema_version": "1.0",
  "source": "gmail",
  "event_type": "email.message.received",
  "external_id": "gmail_msg:193a8f2c1b04e91a",
  "idempotency_key": "gmail:founder@company.com:193a8f2c1b04e91a",
  "occurred_at": "2026-11-26T17:45:00Z",
  "producer": {
    "connector": "rerir_gmail_sync",
    "sync_job_id": "uuid",
    "account_email": "founder@company.com"
  },
  "payload": {
    "message_id": "193a8f2c1b04e91a",
    "thread_id": "193a8f2c1b04e910",
    "sender": "Sarah Connor <sarah@cyberdyne.com>",
    "recipients": ["founder@company.com"],
    "cc": [],
    "subject": "Re: Pilot timeline & security review",
    "body_text": "We're ready to move forward once SOC2 is shared...",
    "labels": ["INBOX", "IMPORTANT"]
  }
}
```

### 10.2 Core Private Alpha API Surface

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /api/v2/profile`, `POST /api/v2/profile/onboarding-complete` | Bearer JWT (`get_current_user_from_db`) | Returns provisioned user profile, `tenant_id`, `is_admin`, `has_completed_onboarding`. |
| `POST /api/v2/ingest/events` | API Key (`ingest:write`) or Bearer JWT | Deterministic idempotent event ingestion (`202` new / `200` dup / `409` conflict). |
| `GET /api/v2/ingest/events`, `POST /api/v2/ingest/events/{id}/replay` | Admin JWT (`require_admin`) | Sanitized queue monitoring & audited dead-letter replay. |
| `POST /api/v2/capture`, `GET /api/v2/capture/feed`, `POST /api/v2/capture/{id}/commit`, `POST /api/v2/capture/{id}/undo`, `POST /api/v2/capture/proposals/{id}/feedback` | Bearer JWT (or API key on capture) | Interactive capture, review feed, atomic contact-first commit, soft-delete undo, proposal feedback. |
| `GET/POST/PUT/DELETE /api/v2/contacts` | Bearer JWT | Tenant-scoped Postgres contact CRUD with linked company metadata. |
| `GET /api/v2/priority-board` | Bearer JWT | Server-assembled priority items, overdue follow-ups, pending AI proposals. |
| `GET /api/v2/relationships/{id_or_name}/workspace`, `/timeline`, `GET/PUT /context`, `POST /insights/refresh` | Bearer JWT | Unified Postgres workspace, chronological timeline, relationship memory, AI insight synthesis. |
| `GET /api/v2/search?q=...` | Bearer JWT | Tenant-scoped Qdrant semantic retrieval + Postgres hydration. |
| `GET /api/v2/integrations/status`, `POST /google/connect`, `GET /google/callback`, `POST /google/sync`, `POST /disconnect/{provider}`, `GET /sync-jobs` | Bearer JWT (`callback` uses signed CSRF `state`) | Native Google OAuth 2.0, Gmail & Calendar incremental sync, token revocation, job status. |
| `GET /live`, `GET /ready`, `GET /health` | Public (no secrets exposed) | Real subsystem probes (Postgres, Qdrant, Gemini config, worker queue health, OAuth config). |

### 10.3 Durable Processing Lifecycle (Single-Writer Lease Fenced)
1. **Enqueue (`ingest_incoming_event`)** -> row created as `pending`.
2. **Claim (`claim_due_incoming_events`)** -> atomically claims via `FOR UPDATE SKIP LOCKED`, increments `attempts`, mints `lease_token`, sets `lease_expires_at = NOW() + 120s`.
3. **Heartbeat (`renew_incoming_event_lease`)** -> every `30s`; abort local task if `FALSE`.
4. **Link Capture (`ensure_incoming_event_capture`)** -> creates/reuses `capture_events` row (`idempotency_key = 'incoming_event:' || id`).
5. **AI Extraction (`capture_v3.2`)** -> skipped if `raw_extraction IS NOT NULL`; otherwise calls `gemini_model.generate_content_async(..., request_options=RequestOptions(timeout=60.0, retry=NO_SDK_RETRY))` and checkpoints via `record_incoming_event_extraction`.
6. **Persist Proposals (`complete_incoming_event_with_proposals`)** -> ordinal `proposal_index` upsert (preserves IDs, `capture_feedback`, and user decisions), marks `capture_events.status = 'proposals_ready'` and `incoming_events.status = 'completed'`.
7. **Error Transition (`fail_incoming_event`)** -> requires unexpired lease (`lease_expires_at > NOW()`); schedules backoff retry or transitions to `dead_letter` when `attempts >= max_attempts`.

---

## 11. Test Strategy and Acceptance Criteria by Phase

| Phase | Automated Tests Required | Live / Integration Verification | Exit Acceptance Criteria |
|---|---|---|---|
| **Phase 1** | Negative JWT tests (missing/malformed/expired/forged `401`, unprovisioned `403`, non-admin `403`); API-key SHA-256 lookup, null `user_id` preservation, same-tenant `user_id` trigger, scope enforcement; `crypto.py` round-trip/tamper tests; repository tenant-scoping & non-soft-delete tests. | Run `0001`–`0008` on `zoyozvgeipxawsoeycob`; verify all 20 tables (18 + `incoming_events` + `relationship_contexts`), RLS, anon/authenticated rejection on `api_keys`/`incoming_events`/token columns; sign up test user and verify `tenants` + `users` auto-provisioned. | Zero auth bypasses; 100% migrations applied cleanly; frontend authenticates against `zoyozvgeipxawsoeycob`; `pytest` green. |
| **Phase 2** | `RerirEvent` schema validation; Gmail/Calendar normalizer fixtures (multipart MIME, HTML strip, multi-attendee events); all 5 ingestion idempotency conflict cases (`202`, exact `200`, external-id `200`, reused-key `409`, cross-collision `409`); worker lease claim, heartbeat renewal, stale-worker fencing on checkpoint/complete/fail, dead-letter cap, and admin replay auth tests. | Live RPC round-trip tests against `zoyozvgeipxawsoeycob` with two concurrent simulated worker IDs verifying `SKIP LOCKED` and lease fencing. | Events enqueue idempotently, workers claim and recover abandoned leases without duplicate state writes, dead-letter replay requires DB-verified admin. |
| **Phase 3** | Worker capture-event atomic linking on retry; skipping Gemini when `raw_extraction` exists; `proposal_index` ordinal upsert preserving UUIDs, `capture_feedback`, and already-decided proposals; `commit_capture` contact-first ordering + `deals.capture_event_id` + `undo_capture`; `v3.2` prompt enforcement test; zero changes to benchmark files (`git diff results/ backend/ai/prompts/capture_v3.2.json`). | End-to-end ingestion -> worker -> Gemini v3.2 -> `capture_events` -> `capture_proposals` -> commit -> undo against live Supabase + local Qdrant (1–2 controlled test events). | Zero duplicate captures/proposals under retries; commit creates Postgres + tenant-scoped Qdrant records; undo cleanly soft-deletes all entity types including deals. |
| **Phase 4** | Contact email/name/trgm resolution & company domain linking unit tests (verifying freemail exclusion and 0 silent ambiguous merges); tenant-isolated Qdrant `/api/v2/search` tests (Tenant A never sees Tenant B); workspace/timeline/context/priority-board API contract tests; frontend `tsc -b && vite build` clean compilation. | Verify `People`, `PriorityBoard`, and `RelationshipWorkspace` render real Postgres + Qdrant data with zero `404` or `TypeError` console errors; verify semantic search returns relevant past context. | All V3.1 frontend pages load cleanly from V2 Postgres+Qdrant APIs; zero unauthenticated/cross-tenant data leaks in `main.py`. |
| **Phase 5** | OAuth CSRF `state` signing/tamper/expiry tests; encrypted token storage & automatic refresh + `invalid_grant` revocation tests (mocked Google HTTP via `httpx`); Gmail `historyId` incremental sync + 404 fallback; Calendar `syncToken` incremental sync + 410 fallback; noise/solo-event filtering; zero plaintext tokens returned in any API response. | Real Google OAuth consent flow with test Google account; live Gmail + Calendar initial sync and second incremental sync verifying cursor advancement and 0 duplicate events. | Real Google account connects, syncs real emails & meetings into `incoming_events` -> proposals, refreshes tokens safely, and disconnects cleanly with Google token revocation. |
| **Phase 6** | Automated E2E smoke test script (`tests/test_phase6_e2e_private_alpha.py`) exercising the API chain. | Full manual + documented walkthrough of all 8 Private Alpha steps with a fresh test account and real Gmail/Calendar inbox. | All 8 steps pass consecutively without manual DB fixes, mock data, or console/server errors. |
| **Phase 7** | Regression tests for any added observability, push webhooks, or UI polish. | Load/latency verification and clean production build check. | Only started after Phase 6 sign-off. |

---

## 12. External Service Requirements & Potential Recurring Costs

Keeping costs minimal per architectural direction (**no n8n, Redis, Kafka, or Celery broker**):

| Service | Role in Private Alpha | Setup Requirement | Expected Cost (Private Alpha) |
|---|---|---|---|
| **Supabase (`zoyozvgeipxawsoeycob`)** | Postgres source of truth, Auth, RLS, `incoming_events` durable queue, `sync_jobs` | Apply `0001`–`0008`; configure Auth redirect URLs | **\$0/mo** (Free tier: 500 MB DB, 50k MAUs; note free projects pause after 7 days of inactivity — upgrade to Pro \$25/mo only when continuous uptime is needed) |
| **Qdrant (Local Docker / Self-Hosted)** | Semantic vector retrieval (`384`-dim `BAAI/bge-small-en-v1.5`) | Already running locally; preserve existing collections | **\$0/mo** locally (or Qdrant Cloud Free 1 GB cluster later) |
| **Google Gemini API (`gemini-2.5-flash`)** | AI Capture v3.2 extraction & relationship synthesis | Already configured in `.env` | **~\$0.00025 per capture** (64-case benchmark cost \$0.0163 total; ~\$1–\$5/mo for Private Alpha usage) |
| **Google Cloud Platform (Gmail API & Google Calendar API)** | OAuth 2.0 + read-only email & calendar sync | Create GCP project, enable Gmail API & Calendar API, configure OAuth Consent Screen in **Testing mode** (up to 100 test users — **no paid CASA security audit required during Private Alpha!**), create Web OAuth Client ID/Secret | **\$0/mo** (Gmail & Calendar APIs are free within generous per-user quotas; **Note:** Publishing to external public users beyond 100 test users later requires Google Restricted Scope Verification / CASA Tier 2 assessment — plan for that only before public launch) |
| **FastAPI + Python Worker + Vite Frontend** | Local / single-VM runtime (1 API process + 1 worker process) | Run locally or on a single small VPS/container | **\$0/mo** local (or ~\$5–\$12/mo single VM when deploying remotely) |
| **Sentry / PostHog (Optional — Phase 7)** | Error tracking & product analytics | Optional env vars | **\$0/mo** (Free developer tiers) |

**Total Estimated Recurring Cost for Private Alpha:** **\$0/mo locally** (plus pennies in Gemini API usage), avoiding \$50–\$200+/mo of unnecessary n8n/Redis/Kafka hosting.

### 12.1 Gmail & Google Calendar Privacy, Data Governance & Verification Policy

| Dimension | Exact Specification |
|---|---|
| **Gmail Scopes & Processed Fields** | Strictly read-only (`gmail.readonly`). Reads `id`, `threadId`, `historyId`, `internalDate`, `labelIds`; allowlisted headers only (`From`, `To`, `Cc`, `Subject`, `Date`, `Message-ID`, `In-Reply-To`, `References`, `List-Unsubscribe`); and sanitized plain-text MIME body (HTML tags/scripts stripped, capped at **8,000 chars**). **Never processes:** attachments, `SPAM`, `TRASH`, `DRAFT`, `CATEGORY_PROMOTIONS`, `CATEGORY_SOCIAL`, `CATEGORY_FORUMS`, or bulk/automated senders (`noreply@`, `List-Unsubscribe`, `Precedence: bulk`). |
| **Calendar Scopes & Processed Fields** | Strictly read-only (`calendar.readonly`). Reads primary calendar `id`, `status`, `updated`, `summary`, `description` (capped at **4,000 chars**), `start`, `end`, `organizer`, `attendees` (`email`, `displayName`, `responseStatus`), `location`, `hangoutLink`. **Never processes:** solo/empty blocks with zero external attendees, `visibility IN ('private', 'confidential')`, `status = 'cancelled'`, or calendar attachments. |
| **Data Sent to Gemini** | Only the filtered, sanitized text representation (`From`/`To`/`Subject`/`Date`/body or meeting title/attendees/description) + tenant contact names/IDs for entity matching. **Google Limited Use Policy Requirement:** Free-tier Gemini API keys may allow Google product-improvement use; before onboarding any external beta user (or real third-party emails), Rerir **MUST use a Paid/Pay-As-You-Go Gemini API billing tier** (or Vertex AI) where prompts/responses are contractually excluded from model training. |
| **Data Persisted & Human-in-the-Loop** | `incoming_events.raw_payload` & `raw_extraction` (`service_role` only, scrubbed after **30 days**); `capture_events.raw_content` & `capture_proposals` (awaiting review); structured `contacts`/`companies`/`interactions`/`deals`/`followups`/`relationship_contexts` and **Qdrant vectors are written ONLY after explicit user approval** (never auto-indexed raw rejected emails). |
| **Consent, Disconnect & Token Revocation** | Explicit pre-OAuth consent disclosure in Onboarding/Settings. On `POST /api/v2/integrations/disconnect/google`: (1) decrypt token in memory (never logged), (2) call `POST https://oauth2.googleapis.com/revoke` (10s timeout, resilient to already-revoked tokens), (3) wipe `access_token_enc`, `refresh_token_enc`, `sync_cursors` and set `status = 'disconnected'` via `service_role`, (4) cancel pending `sync_jobs`, (5) record `INTEGRATION_DISCONNECTED` in `audit_logs`. |
| **Retention & Deletion** | `incoming_events` raw payload/extraction scrubbed after **30 days**; `sync_jobs` retained **90 days**. Disconnect preserves already-approved CRM memories by default unless user selects **"Disconnect & Purge Synced Data"** (deletes tenant `incoming_events` + unapproved synced captures). Full account deletion cascades Postgres `DELETE FROM tenants` + deletes all tenant points in Qdrant (`tenant_id` filter). |
| **Google OAuth Testing-Mode vs. External Beta Limitations** | **Private Alpha (GCP Testing Mode — \$0):** Cap of **100 manually whitelisted test users**; **refresh tokens automatically expire after 7 days** (`invalid_grant` — handled via `status = 'reauth_required'` + UI reconnect prompt); users see Google's unverified-app interstitial. **Before External Beta (>100 users / public):** Must complete Google OAuth Sensitive Scope verification (`calendar.readonly`: verified domain, Privacy Policy URL, OAuth demo video) **AND** Google Restricted Scope verification (`gmail.readonly`) including an annual **CASA Tier 2** security assessment (typically **\$500–\$1,800+/yr** + 2–6 weeks review lead time). |

---

## 13. Risks, Blockers, and Architectural Decisions Requiring Approval

### 13.1 Active Blockers (Ranked by Priority)
1. **[P0 — Blocks Phase 1] Implementation & Migration Execution Approval:** Migrations `0001`–`0008` cannot be created/applied and `deps.py` auth bypass cannot be patched until you authorize Phase 1.
2. **[P0 — Blocks Phase 1 Frontend Login] Frontend Supabase Environment Re-pointing:** `frontend/.env.local` still points to `uxyvadidakddtwuinxib.supabase.co` and must be updated to `zoyozvgeipxawsoeycob.supabase.co` + matching anon key.
3. **[P1 — Blocks Phase 5] Google Cloud OAuth Credentials Missing:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` are missing from `.env`. You will need to create a GCP OAuth 2.0 Web Client (in "Testing" mode with your test Google account added under Test Users) and enable Gmail API + Google Calendar API before Phase 5 live verification.
4. **[P1 — Blocks Phase 1 Git Hygiene] Existing Uncommitted Changes & `test_token.txt`:** Four tracked files have uncommitted edits (`main.py`, `0007_beta_operations.sql`, `combined_migrations.sql`, `test_private_alpha_bridge.py`) and `test_token.txt` is tracked in Git.

### 13.2 Technical & Operational Risks
- **Stateless Gemini Duplicate-Call Window:** If a worker crashes or loses DB connectivity past the 120s lease after dispatching an HTTP request to Gemini and before `record_incoming_event_extraction` commits, a second worker may re-invoke Gemini (capped by `max_attempts`). Database state remains strictly single-writer fenced via `lease_token` + `lease_expires_at > NOW()`.
- **Existing Qdrant Data Without `tenant_id`:** Legacy Qdrant points inserted before tenant isolation may lack `tenant_id` in their payload. Preserving Qdrant collections untouched means new tenant-scoped queries will only return points stamped with the authenticated user's `tenant_id` (clean isolation, zero cross-tenant leakage).
- **Supabase Free-Tier Auto-Pause:** Free-tier Supabase projects pause after 7 days of inactivity; keep active during Private Alpha testing.
- **Google Restricted Scope Verification (Post-Alpha):** `gmail.readonly` is a Google Restricted Scope. In GCP "Testing" mode (up to 100 explicitly listed test emails), it works immediately at \$0 cost (refresh tokens expire after 7 days in Testing mode, which Phase 5's `reauth_required` state handles cleanly). Moving to public launch later requires Google app verification.

### 13.3 Architectural Decisions Requiring Explicit Approval
1. **Signup Provisioning Strategy:** Approve automatic `AFTER INSERT ON auth.users` Postgres trigger (`handle_new_auth_user`) creating a dedicated `tenants` + `users` (`is_admin = TRUE`) workspace for each new signup in Private Alpha (1 user = 1 workspace initially, multi-member invite flow deferred to Phase 7).
2. **Structured Relationship Context Table (`public.relationship_contexts`):** Approve adding `public.relationship_contexts` in migration `0008` so relationship memory, health, risks, opportunities, and summaries live durably in Postgres (fixing `RelationshipWorkspace.tsx`'s missing `/relationship-context` endpoint) rather than Qdrant's dummy 1-dim `ai_metadata` collection.
3. **Legacy V1 Endpoints in `main.py`:** Approve gating legacy V1 endpoints behind `Depends(get_db)` + strict `tenant_id` scoping (and removing unauthenticated `/test-gemini` and mock `/calendar/*`) during Phase 4, keeping V2 Postgres+Qdrant as the sole canonical path.
4. **Native Google OAuth via `httpx` (Zero New Packages):** Approve using already-installed `httpx` + `googleapiclient` (or direct REST via `httpx`) for Google OAuth 2.0, Gmail API, and Calendar API instead of adding `google-auth-oauthlib`, and deferring archival/removal of unused `backend/n8n_workflows/` and `redis` to Phase 7.
5. **Initial Sync Window & Cost Guardrails:** Approve default Private Alpha initial sync window of **last 14 days (max 50 Gmail threads + upcoming/recent 30-day Calendar events)** per connection to protect Gemini quota and keep first-sync latency fast.

---

## 14. Definition of Done for Private Alpha

Rerir reaches Private Alpha **Definition of Done** when **all** of the following are verified with evidence:

1. **Security & Isolation Verified:**
   - All 20 Postgres tables live in `zoyozvgeipxawsoeycob` with RLS enabled; `api_keys`, `incoming_events`, and `integration_connections` encrypted token columns are completely inaccessible to `anon`/`authenticated`.
   - Zero auth bypasses (`deps.py` fails closed on missing/malformed/expired/forged JWTs); cross-tenant reads/writes rejected across Postgres and Qdrant.
   - All OAuth tokens encrypted at rest via AES-256-GCM (`backend/crypto.py`); all API keys stored strictly as SHA-256 hashes.
2. **Real 8-Step User Journey Passes End-to-End (Zero Mocks):**
   - [ ] Step 1: Fresh user signs up in the frontend and lands in an auto-provisioned tenant workspace.
   - [ ] Step 2: User connects real Gmail and Google Calendar via Google OAuth 2.0.
   - [ ] Step 3: Rerir sync worker ingests real emails and calendar events through `incoming_events` without duplicates.
   - [ ] Step 4: Contacts and companies are accurately resolved/linked without wrong merges.
   - [ ] Step 5: Frozen `capture_v3.2` generates meaningful proposals with confidence & source evidence.
   - [ ] Step 6: User approves, edits, rejects, and undoes proposals cleanly in the UI.
   - [ ] Step 7: Contact workspace displays updated chronological timeline, structured relationship memory, and commitments with zero 404s.
   - [ ] Step 8: User retrieves relevant relationship context later via tenant-scoped semantic search (`GET /api/v2/search`).
3. **Reliability & Preservation Verified:**
   - All unit, security, idempotency, lease-fencing, and integration tests pass (`pytest` 100% green) and frontend builds cleanly (`npm run build`).
   - Migrations `0001`–`0007`, frozen AI Capture v3.2 benchmark assets/results, Qdrant data, and `job-tracker-ext/` remain completely intact.

---

## 15. Recommended Implementation Sequence, Checkpoints & Reassessed Effort Estimates

> **Estimate Basis (Reassessed in v1.1):** Distinguishes pure **Implementation** time from **Testing & Debugging** (negative security tests, live RLS/RPC edge cases, MIME/Calendar quirks, frontend/backend schema debugging) and **External / Approval Delays** (checkpoint review pauses, Supabase SQL execution handoffs, GCP OAuth setup). Single Senior Staff Engineer working focused sessions.

| Phase / Checkpoints | Scope Summary | Core Impl | Testing & Debug | Total Active Eng | External / Approval Delays | Checkpoint Gate |
|---|---|---:|---:|---:|---|---|
| **Phase 1 (1A–1E)** | 1A: Security code + `test_token.txt` cleanup; 1B: Offline security tests; 1C: Audited `0008` SQL; 1D: Live `0001`–`0008` deploy & RLS probes; 1E: `frontend/.env.local` + signup E2E. | 1.5 d | 1.5 d | **3.0 d** | 0.5 – 1.5 d (5 micro-gates + Supabase SQL run) | 1A -> 1B -> 1C -> 1D -> 1E sequential sign-off |
| **Phase 2** | `RerirEvent` envelope, Gmail/Calendar normalizers, `POST /api/v2/ingest/events` + admin replay, lease-fenced Python worker loop, real `/health`. | 1.5 d | 1.5 d | **3.0 d** | 0.5 d (Phase 2 review) | Dual-lock idempotency & concurrent lease-fencing verified live |
| **Phase 3** | Connect worker to frozen `capture_v3.2` (`RequestOptions` timeout/no-retry), `raw_extraction` checkpoint, `proposal_index` upsert, `commit`/`undo`/dispatcher fixes, review inbox UI. | 1.5 d | 1.5 d | **3.0 d** | 0.5 d (Phase 3 review) | 0 duplicate captures/proposals on retry; commit & undo verified; v3.2 untouched |
| **Phase 4** | Contact + company entity resolver, V2 `relationships.py` (workspace, timeline, context, insights, tenant-scoped `/api/v2/search`, `/priority-board`), V1 lockdown, frontend fixes (`People`, `PriorityBoard`, `RelationshipWorkspace`). | 2.5 d | 2.0 d | **4.5 d** | 0.5 – 1.0 d (UI & API review) | Zero 404/`TypeError` across frontend; tenant-isolated semantic search verified |
| **Phase 5** | Native Google OAuth 2.0 (`httpx`), Gmail `historyId` sync, Calendar `syncToken` sync, periodic sync scheduler, rewrite `integrations.py`, enable frontend Google Connect UI + consent/revoke UX. | 2.5 d | 2.5 d | **5.0 d** | **1.0 – 3.0 d** (GCP OAuth project/consent screen setup + real inbox edge cases) | Real Google account connects, syncs incrementally, refreshes & revokes tokens |
| **Phase 6** | Automated E2E smoke test + full 8-step real-account Private Alpha walkthrough + stabilization bugfixes. | 0.5 d | 2.0 d | **2.5 d** | 0.5 – 1.0 d (Live user walkthrough) | All 8 Private Alpha Definition-of-Done steps pass consecutively |
| **Total (Phases 1–6)** | **Working End-to-End Private Alpha** | **10.0 d** | **11.0 d** | **21.0 active eng days** | **3.5 – 8.0 calendar days** | **Realistic Calendar Window: 4 – 6 weeks** |
| **Phase 7 (Post-Alpha)** | UI polish, push webhooks, observability, legacy V1 & `n8n`/`redis` cleanup; optional Google external verification. | 3.0–6.0 d | 2.0–4.0 d | **5.0 – 10.0 d** | **2 – 6 calendar weeks** (if pursuing Google Restricted Scope / CASA Tier 2 audit) | Starts strictly after Phase 6 sign-off |

---

## 16. Revision History

| Version | Date | Summary of Changes |
|---|---|---|
| **v1.0** | 2026-11-26 | Initial comprehensive 15-section Master Implementation Plan and Private Alpha Roadmap based on full read-only audit of backend, migrations `0001`–`0007`, tests, environment, and React frontend. |
| **v1.1** | 2026-11-26 | Pre-Phase 1 Final Review Closure: (1) Audited Migration `0008` — replaced composite advisory lock with deadlock-free ordered dual 64-bit `hashtextextended` locks covering both uniqueness constraints; caught and closed `0001` `users` RLS infinite recursion (`42P17`) and `users` self-escalation `UPDATE` vulnerability; locked down all 6 unprotected `0004`/`0005` tables; added `ai_audit_logs` append-only insert policy, `sync_cursors JSONB`, and extension-free `pg_catalog.sha256` backfill; hardened all `SECURITY DEFINER` functions with `SET search_path = pg_catalog, public`. (2) Completed safe metadata & git-history audit of `test_token.txt` (expired ES256 `authenticated` JWT from deprecated project `uxyvadidakddtwuinxib`, committed in `0f88736e`) with exact remediation plan. (3) Added complete Gmail & Google Calendar privacy, retention, deletion, revocation, Gemini billing-tier, and Google OAuth Testing-mode vs. CASA verification policy (Section 12.1). (4) Decomposed Phase 1 into 5 independently gated checkpoints (`1A`–`1E`). (5) Reassessed estimates separating core implementation (`10d`), testing/debugging (`11d`), and external/approval delays (`4–6 calendar weeks` realistic to Private Alpha). |
| **v1.2** | 2026-11-27 | Checkpoint 1C.1 Final Migration Correctness Closure: (1) Added `'superseded'` to `proposal_status` enum and trailing-proposal superseding (`proposal_index > v_new_count`) in `complete_incoming_event_with_proposals` so fewer-proposal retries never leave stale pending rows while preserving UUIDs, `capture_feedback`, and user decisions. (2) Tightened `ai_audit_logs` to `service_role`-only writes (`FORCE RLS`, `SELECT` only for `authenticated`); Phase 3 `capture.py` will write via `get_service_db_client()`. (3) Tightened `public.users` (`updated_at` removed from client `UPDATE` grant, `created_at` added to immutability trigger, orphan-tenant cleanup on `handle_new_auth_user` conflict). (4) Fixed `22003` numeric overflow risk on `confidence` casting, added cross-tenant `resolved_contact_id` verification, added `NOT NULL` tenant guards on `background_jobs`/`capture_feedback`/`ai_audit_logs`/`sync_jobs`, and added parameter validation & bounds clamping across all worker/admin RPCs. (5) Recorded honest PostgreSQL execution boundary (no local SQL parser installed; Docker available for optional disposable local Postgres dry-run upon approval). |
| **v1.3** | 2026-11-27 | Checkpoint 1C.1b Capture Proposal Permission Hardening: (1) Locked `public.capture_proposals` to `service_role`-only writes (`FORCE ROW LEVEL SECURITY`, `GRANT SELECT` only for `authenticated` — zero authenticated `INSERT`, `UPDATE`, or `DELETE`, preventing forged proposals and cascade deletion of `capture_feedback`). (2) Added defense-in-depth `BEFORE UPDATE` trigger `public.enforce_capture_proposal_transitions()` blocking provenance tampering, transitions out of `'superseded'`, system-only statuses, illegal terminal transitions for non-privileged roles (`42501`), and direct `service_role` commits of `'superseded'` proposals (`23514`) while preserving worker `superseded -> pending` retry recovery. (3) Documented exact Phase 3 `capture.py` `get_service_db_client()` writes, `409 Conflict` pre-validation for superseded proposals, conditional updates, and `get_feed` filtering. |
