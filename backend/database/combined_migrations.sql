BEGIN;

-- ==========================================
-- 0001_initial_schema_up.sql
-- ==========================================

-- Migration: 0001_initial_schema_up.sql
-- Description: Initial schema setup with expanded relationship intelligence entities.

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. ENUMS
CREATE TYPE deal_stage_type AS ENUM ('lead', 'qualified', 'demo', 'proposal', 'negotiation', 'won', 'lost');
CREATE TYPE followup_status_type AS ENUM ('open', 'done', 'cancelled');
CREATE TYPE interaction_type AS ENUM ('meeting', 'email', 'call', 'message', 'note');

-- 2. TABLES

-- TENANTS
CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- USERS
CREATE TABLE users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    tenant_id UUID REFERENCES tenants(id) NOT NULL,
    email TEXT NOT NULL,
    display_name TEXT,
    role TEXT DEFAULT 'admin',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- COMPANIES
CREATE TABLE companies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES tenants(id) NOT NULL,
    name TEXT NOT NULL,
    domain TEXT,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- CONTACTS
CREATE TABLE contacts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES tenants(id) NOT NULL,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    canonical_name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    job_title TEXT,
    linkedin_url TEXT,
    timezone TEXT,
    location TEXT,
    owner_id UUID REFERENCES users(id),
    created_by UUID REFERENCES users(id),
    last_interaction_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- DEALS
CREATE TABLE deals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES tenants(id) NOT NULL,
    contact_id UUID REFERENCES contacts(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    value NUMERIC DEFAULT 0,
    stage deal_stage_type NOT NULL,
    created_by UUID REFERENCES users(id),
    updated_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- FOLLOWUPS
CREATE TABLE followups (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES tenants(id) NOT NULL,
    contact_id UUID REFERENCES contacts(id) ON DELETE CASCADE,
    task TEXT NOT NULL,
    status followup_status_type DEFAULT 'open',
    due_date TIMESTAMP WITH TIME ZONE,
    priority TEXT,
    channel TEXT DEFAULT 'email',
    description TEXT,
    created_by UUID REFERENCES users(id),
    completed_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    completed_at TIMESTAMP WITH TIME ZONE
);

-- INTERACTIONS (Canonical Source for Qdrant Semantic Memory)
CREATE TABLE interactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES tenants(id) NOT NULL,
    contact_id UUID REFERENCES contacts(id) ON DELETE CASCADE,
    type interaction_type NOT NULL,
    source TEXT, -- e.g., 'gmail_integration', 'manual', 'meet_extension'
    raw_content TEXT,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. RLS (ROW LEVEL SECURITY)

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE interactions ENABLE ROW LEVEL SECURITY;

-- Tenants
CREATE POLICY "Users can view own tenant" ON tenants
FOR SELECT USING (id = (SELECT tenant_id FROM users WHERE id = auth.uid()));

-- Users
CREATE POLICY "Users can view users in own tenant" ON users
FOR SELECT USING (tenant_id = (SELECT tenant_id FROM users WHERE id = auth.uid()));

CREATE POLICY "Users can update own profile" ON users
FOR UPDATE USING (id = auth.uid());

-- Companies
CREATE POLICY "Users can manage companies in own tenant" ON companies
FOR ALL USING (tenant_id = (SELECT tenant_id FROM users WHERE id = auth.uid()));

-- Contacts
CREATE POLICY "Users can manage contacts in own tenant" ON contacts
FOR ALL USING (tenant_id = (SELECT tenant_id FROM users WHERE id = auth.uid()));

-- Deals
CREATE POLICY "Users can manage deals in own tenant" ON deals
FOR ALL USING (tenant_id = (SELECT tenant_id FROM users WHERE id = auth.uid()));

-- Followups
CREATE POLICY "Users can manage followups in own tenant" ON followups
FOR ALL USING (tenant_id = (SELECT tenant_id FROM users WHERE id = auth.uid()));

-- Interactions
CREATE POLICY "Users can manage interactions in own tenant" ON interactions
FOR ALL USING (tenant_id = (SELECT tenant_id FROM users WHERE id = auth.uid()));


-- ==========================================
-- 0002_indexes_and_constraints_up.sql
-- ==========================================

-- Migration: 0002_indexes_and_constraints_up.sql
-- Description: Add unique constraints and performance indexes for production readiness.

-- Unique Constraints
CREATE UNIQUE INDEX IF NOT EXISTS unique_contact_per_tenant ON contacts (tenant_id, canonical_name);
CREATE UNIQUE INDEX IF NOT EXISTS unique_email_per_tenant ON contacts (tenant_id, email) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS unique_company_per_tenant ON companies (tenant_id, name);

-- Search Performance
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_contacts_canonical_name_trgm ON contacts USING gin (canonical_name gin_trgm_ops);

-- Foreign Key Indexes (Postgres does NOT auto-index FKs)
CREATE INDEX IF NOT EXISTS idx_contacts_tenant_id ON contacts (tenant_id);
CREATE INDEX IF NOT EXISTS idx_contacts_company_id ON contacts (company_id);
CREATE INDEX IF NOT EXISTS idx_deals_tenant_id ON deals (tenant_id);
CREATE INDEX IF NOT EXISTS idx_deals_contact_id ON deals (contact_id);
CREATE INDEX IF NOT EXISTS idx_followups_tenant_id ON followups (tenant_id);
CREATE INDEX IF NOT EXISTS idx_followups_contact_id ON followups (contact_id);
CREATE INDEX IF NOT EXISTS idx_interactions_tenant_id ON interactions (tenant_id);
CREATE INDEX IF NOT EXISTS idx_interactions_contact_id ON interactions (contact_id);
CREATE INDEX IF NOT EXISTS idx_users_tenant_id ON users (tenant_id);


-- ==========================================
-- 0003_capture_engine_up.sql
-- ==========================================

-- Migration: 0003_capture_engine_up.sql
-- Description: Core tables and types for the Universal Capture Engine.

CREATE TYPE capture_input_type AS ENUM (
    'typed_note',
    'meeting_transcript', 
    'email',
    'chat_export',
    'voice_transcript',
    'pdf_document',
    'screenshot',
    'calendar_event',
    'api_webhook'
);

CREATE TYPE capture_source AS ENUM (
    'webapp',
    'browser_extension',
    'meet_extension',
    'email_forward',
    'api',
    'share_sheet',
    'import'
);

CREATE TABLE capture_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES tenants(id) NOT NULL,
    user_id UUID REFERENCES users(id) NOT NULL,
    
    input_type capture_input_type NOT NULL,
    source capture_source NOT NULL DEFAULT 'webapp',
    raw_content TEXT NOT NULL,
    
    metadata JSONB DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending',
    
    resolved_contact_id UUID REFERENCES contacts(id),
    resolved_contact_name TEXT,
    
    captured_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    processed_at TIMESTAMP WITH TIME ZONE,
    committed_at TIMESTAMP WITH TIME ZONE,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_capture_events_tenant ON capture_events(tenant_id);
CREATE INDEX idx_capture_events_status ON capture_events(tenant_id, status);
CREATE INDEX idx_capture_events_contact ON capture_events(resolved_contact_id);

CREATE TYPE proposal_type AS ENUM (
    'create_memory',
    'create_followup',
    'create_deal',
    'update_deal',
    'create_contact',
    'update_contact',
    'log_interaction',
    'competitor_mention',
    'buying_signal',
    'risk_flag'
);

CREATE TYPE proposal_status AS ENUM (
    'pending',
    'accepted',
    'rejected',
    'edited',
    'auto_accepted'
);

CREATE TABLE capture_proposals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    capture_event_id UUID REFERENCES capture_events(id) ON DELETE CASCADE NOT NULL,
    tenant_id UUID REFERENCES tenants(id) NOT NULL,
    
    proposal_type proposal_type NOT NULL,
    proposed_data JSONB NOT NULL,
    
    confidence NUMERIC(3,2) NOT NULL DEFAULT 0.50,
    reasoning TEXT,
    
    status proposal_status NOT NULL DEFAULT 'pending',
    user_edited_data JSONB,
    
    committed_entity_type TEXT,
    committed_entity_id TEXT,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    decided_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_proposals_capture_event ON capture_proposals(capture_event_id);
CREATE INDEX idx_proposals_tenant_status ON capture_proposals(tenant_id, status);

-- Add capture provenance to existing tables
ALTER TABLE interactions ADD COLUMN IF NOT EXISTS capture_event_id UUID REFERENCES capture_events(id);
ALTER TABLE followups ADD COLUMN IF NOT EXISTS capture_event_id UUID REFERENCES capture_events(id);

-- RLS Policies
ALTER TABLE capture_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE capture_proposals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage capture_events in own tenant" ON capture_events
FOR ALL USING (tenant_id = (SELECT tenant_id FROM users WHERE id = auth.uid()));

CREATE POLICY "Users can manage capture_proposals in own tenant" ON capture_proposals
FOR ALL USING (tenant_id = (SELECT tenant_id FROM users WHERE id = auth.uid()));


-- ==========================================
-- 0004_production_hardening.sql
-- ==========================================

-- Migration 0004: Production Hardening

-- API Keys Table
CREATE TABLE IF NOT EXISTS api_keys (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
    key TEXT UNIQUE NOT NULL,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Background Jobs Table
CREATE TABLE IF NOT EXISTS background_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
    job_type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', -- pending, running, completed, failed
    payload JSONB,
    result JSONB,
    error TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    started_at TIMESTAMP WITH TIME ZONE,
    finished_at TIMESTAMP WITH TIME ZONE
);

-- Integration Connections Table (Replacing Qdrant for OAuth tokens)
CREATE TABLE IF NOT EXISTS integration_connections (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'production',
    status TEXT NOT NULL DEFAULT 'connected',
    access_token TEXT,
    refresh_token TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Feature Flags Table
CREATE TABLE IF NOT EXISTS feature_flags (
    name TEXT PRIMARY KEY,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    description TEXT
);

-- Insert default flags
INSERT INTO feature_flags (name, enabled, description) VALUES
('use_async_jobs', FALSE, 'Routes Capture Engine workloads to Postgres background jobs instead of running synchronously.'),
('v2_capture_routing', TRUE, 'Ensures all legacy endpoints route logic to the Capture Engine.')
ON CONFLICT (name) DO NOTHING;


-- ==========================================
-- 0005_token_encryption.sql
-- ==========================================

-- Migration 0005: OAuth Token Encryption & Rate Limit Audit
--
-- Adds encrypted token columns alongside the plaintext ones.
-- After backfill, the plaintext columns will be dropped in a future migration.

ALTER TABLE integration_connections
    ADD COLUMN IF NOT EXISTS access_token_enc TEXT,
    ADD COLUMN IF NOT EXISTS refresh_token_enc TEXT,
    ADD COLUMN IF NOT EXISTS encryption_key_id TEXT DEFAULT 'v1';

-- Audit log table for destructive mutations and security events
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID,
    action TEXT NOT NULL,
    entity_type TEXT,
    entity_id TEXT,
    details JSONB,
    ip_address TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Rate limit overrides per tenant (optional)
CREATE TABLE IF NOT EXISTS rate_limit_overrides (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    requests_per_minute INTEGER NOT NULL DEFAULT 60,
    ai_requests_per_minute INTEGER NOT NULL DEFAULT 10,
    burst_size INTEGER NOT NULL DEFAULT 15,
    ai_burst_size INTEGER NOT NULL DEFAULT 3
);


-- ==========================================
-- 0006_trust_sprint.sql
-- ==========================================

-- Migration 0006: Trust Sprint
-- Adds Trust Layer foundations: Soft Deletes, Capture Feedback, and AI Audit Logs

-- 1. Soft Deletion Columns
ALTER TABLE contacts 
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES users(id),
    ADD COLUMN IF NOT EXISTS undo_event_id UUID;

ALTER TABLE deals 
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES users(id),
    ADD COLUMN IF NOT EXISTS undo_event_id UUID;

ALTER TABLE followups 
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES users(id),
    ADD COLUMN IF NOT EXISTS undo_event_id UUID;

ALTER TABLE interactions 
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES users(id),
    ADD COLUMN IF NOT EXISTS undo_event_id UUID;

ALTER TABLE capture_proposals 
    ADD COLUMN IF NOT EXISTS human_summary TEXT,
    ADD COLUMN IF NOT EXISTS confidence_reasons JSONB DEFAULT '[]',
    ADD COLUMN IF NOT EXISTS source_context JSONB DEFAULT '{}';

-- 2. Capture Feedback Table (Learning Engine Data Store)
CREATE TABLE IF NOT EXISTS capture_feedback (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
    capture_proposal_id UUID REFERENCES capture_proposals(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id),
    correction JSONB NOT NULL,
    reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. AI Audit Logs (The permanent reproducible history)
CREATE TABLE IF NOT EXISTS ai_audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id),
    capture_event_id UUID REFERENCES capture_events(id) ON DELETE CASCADE,
    prompt_version TEXT,
    model TEXT NOT NULL,
    confidence NUMERIC(3,2),
    evidence JSONB,
    action TEXT NOT NULL,
    undo_id UUID,
    user_approved BOOLEAN DEFAULT FALSE,
    execution_time_ms INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- RLS Policies
ALTER TABLE capture_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage capture_feedback in own tenant" ON capture_feedback;
CREATE POLICY "Users can manage capture_feedback in own tenant" ON capture_feedback
FOR ALL USING (tenant_id = (SELECT tenant_id FROM users WHERE id = auth.uid()));

DROP POLICY IF EXISTS "Users can view ai_audit_logs in own tenant" ON ai_audit_logs;
CREATE POLICY "Users can view ai_audit_logs in own tenant" ON ai_audit_logs
FOR SELECT USING (tenant_id = (SELECT tenant_id FROM users WHERE id = auth.uid()));


-- ==========================================
-- 0007_beta_operations.sql
-- ==========================================

-- Migration: 0007_beta_operations.sql
-- Description: Adds is_admin for Beta Dashboard authorization and creates sync_jobs table for resumable syncs.

-- 1. Add is_admin to users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT false;

-- 2. Create sync_jobs table for resumable background syncs
CREATE TYPE sync_job_status AS ENUM ('pending', 'processing', 'paused', 'completed', 'failed');

CREATE TABLE IF NOT EXISTS sync_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
    provider TEXT NOT NULL, -- e.g., 'google_gmail', 'google_calendar'
    status sync_job_status DEFAULT 'pending',
    total_items INTEGER DEFAULT 0,
    processed_items INTEGER DEFAULT 0,
    resume_cursor TEXT, -- Store pagination token or history ID
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Index for querying jobs
CREATE INDEX IF NOT EXISTS idx_sync_jobs_tenant_status ON sync_jobs(tenant_id, status);

-- Trigger for updated_at
CREATE OR REPLACE FUNCTION update_sync_jobs_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_sync_jobs_updated_at ON sync_jobs;
CREATE TRIGGER update_sync_jobs_updated_at
BEFORE UPDATE ON sync_jobs
FOR EACH ROW
EXECUTE FUNCTION update_sync_jobs_updated_at_column();

-- 3. RLS and Tenant Isolation Policies
ALTER TABLE sync_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage sync_jobs in own tenant" ON sync_jobs;
CREATE POLICY "Users can manage sync_jobs in own tenant" ON sync_jobs
FOR ALL USING (tenant_id = (SELECT tenant_id FROM users WHERE id = auth.uid()));

COMMIT;


-- ==========================================
-- 0008_security_and_event_ingestion.sql
-- ==========================================

-- Migration: 0008_security_and_event_ingestion.sql
-- Description: Security hardening (non-recursive RLS, users immutability,
--              signup workspace auto-provisioning, hash-only api_keys,
--              OAuth token column lockdown, RLS closure on 0004/0005 tables),
--              capture/relationship schema alignment, and lease-fenced
--              durable event ingestion with deadlock-free dual advisory locks.

-- ============================================================================
-- 0. ENUM ALIGNMENT (Executed before transactional DDL/RPC block for PG safety)
-- ============================================================================
ALTER TYPE public.proposal_type ADD VALUE IF NOT EXISTS 'merge_contact';
ALTER TYPE public.proposal_status ADD VALUE IF NOT EXISTS 'failed';
ALTER TYPE public.proposal_status ADD VALUE IF NOT EXISTS 'undone';
ALTER TYPE public.proposal_status ADD VALUE IF NOT EXISTS 'superseded';

BEGIN;

-- ============================================================================
-- 1. SHARED HELPER FUNCTIONS (SECURITY DEFINER safe, pinned search_path)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_auth_tenant_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT u.tenant_id
    FROM public.users u
    WHERE u.id = auth.uid()
    LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_auth_tenant_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_auth_tenant_id() TO authenticated, service_role, postgres;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. USERS HARDENING, NON-RECURSIVE RLS CLOSURE & SIGNUP AUTO-PROVISIONING
-- ============================================================================
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS has_completed_onboarding BOOLEAN NOT NULL DEFAULT FALSE;

-- Prevent authenticated users from modifying privileged or identity columns
CREATE OR REPLACE FUNCTION public.enforce_users_immutable_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        IF NEW.id IS DISTINCT FROM OLD.id
           OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
           OR NEW.email IS DISTINCT FROM OLD.email
           OR NEW.role IS DISTINCT FROM OLD.role
           OR NEW.is_admin IS DISTINCT FROM OLD.is_admin
           OR NEW.created_at IS DISTINCT FROM OLD.created_at
        THEN
            RAISE EXCEPTION 'Forbidden: immutable user columns cannot be modified by role %', current_user
                USING ERRCODE = '42501';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_immutable_columns ON public.users;
CREATE TRIGGER trg_users_immutable_columns
    BEFORE UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.enforce_users_immutable_columns();

DROP TRIGGER IF EXISTS update_users_modtime ON public.users;
CREATE TRIGGER update_users_modtime
    BEFORE UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Automatic workspace & profile provisioning on Supabase Auth signup
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_tenant_id UUID;
    v_email TEXT;
    v_display_name TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM public.users u WHERE u.id = NEW.id) THEN
        RETURN NEW;
    END IF;

    v_tenant_id := pg_catalog.gen_random_uuid();
    v_email := COALESCE(NULLIF(BTRIM(NEW.email), ''), NEW.id::text || '@placeholder.local');
    v_display_name := LEFT(
        COALESCE(
            NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
            NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'name'), ''),
            NULLIF(split_part(v_email, '@', 1), ''),
            'User'
        ),
        120
    );

    INSERT INTO public.tenants (id)
    VALUES (v_tenant_id);

    INSERT INTO public.users (
        id,
        tenant_id,
        email,
        display_name,
        role,
        is_admin,
        has_completed_onboarding
    )
    VALUES (
        NEW.id,
        v_tenant_id,
        v_email,
        v_display_name,
        'admin',
        TRUE,
        FALSE
    )
    ON CONFLICT (id) DO NOTHING;

    IF NOT FOUND THEN
        DELETE FROM public.tenants WHERE id = v_tenant_id;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_auth_user() TO service_role, postgres;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Fix 0001 users RLS infinite recursion (42P17) & lock UPDATE to safe columns
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.users FROM anon, authenticated, public;
GRANT SELECT ON TABLE public.users TO authenticated;
GRANT UPDATE (display_name, has_completed_onboarding) ON TABLE public.users TO authenticated;
GRANT ALL ON TABLE public.users TO service_role, postgres;

DROP POLICY IF EXISTS "Users can view users in own tenant" ON public.users;
CREATE POLICY "Users can view users in own tenant"
    ON public.users
    FOR SELECT
    TO authenticated
    USING (id = auth.uid() OR tenant_id = public.get_auth_tenant_id());

DROP POLICY IF EXISTS "Users can update own profile" ON public.users;
CREATE POLICY "Users can update own profile"
    ON public.users
    FOR UPDATE
    TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());

-- Replace 0001/0003/0006/0007 policies to use non-recursive get_auth_tenant_id() + WITH CHECK
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tenants FROM anon, authenticated, public;
GRANT SELECT ON TABLE public.tenants TO authenticated;
GRANT ALL ON TABLE public.tenants TO service_role, postgres;

DROP POLICY IF EXISTS "Users can view own tenant" ON public.tenants;
CREATE POLICY "Users can view own tenant"
    ON public.tenants
    FOR SELECT
    TO authenticated
    USING (id = public.get_auth_tenant_id());

REVOKE ALL ON TABLE public.companies FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.companies TO authenticated;
GRANT ALL ON TABLE public.companies TO service_role, postgres;
DROP POLICY IF EXISTS "Users can manage companies in own tenant" ON public.companies;
CREATE POLICY "Users can manage companies in own tenant"
    ON public.companies
    FOR ALL
    TO authenticated
    USING (tenant_id = public.get_auth_tenant_id())
    WITH CHECK (tenant_id = public.get_auth_tenant_id());

REVOKE ALL ON TABLE public.contacts FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.contacts TO authenticated;
GRANT ALL ON TABLE public.contacts TO service_role, postgres;
DROP POLICY IF EXISTS "Users can manage contacts in own tenant" ON public.contacts;
CREATE POLICY "Users can manage contacts in own tenant"
    ON public.contacts
    FOR ALL
    TO authenticated
    USING (tenant_id = public.get_auth_tenant_id())
    WITH CHECK (tenant_id = public.get_auth_tenant_id());

REVOKE ALL ON TABLE public.deals FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.deals TO authenticated;
GRANT ALL ON TABLE public.deals TO service_role, postgres;
DROP POLICY IF EXISTS "Users can manage deals in own tenant" ON public.deals;
CREATE POLICY "Users can manage deals in own tenant"
    ON public.deals
    FOR ALL
    TO authenticated
    USING (tenant_id = public.get_auth_tenant_id())
    WITH CHECK (tenant_id = public.get_auth_tenant_id());

REVOKE ALL ON TABLE public.followups FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.followups TO authenticated;
GRANT ALL ON TABLE public.followups TO service_role, postgres;
DROP POLICY IF EXISTS "Users can manage followups in own tenant" ON public.followups;
CREATE POLICY "Users can manage followups in own tenant"
    ON public.followups
    FOR ALL
    TO authenticated
    USING (tenant_id = public.get_auth_tenant_id())
    WITH CHECK (tenant_id = public.get_auth_tenant_id());

REVOKE ALL ON TABLE public.interactions FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.interactions TO authenticated;
GRANT ALL ON TABLE public.interactions TO service_role, postgres;
DROP POLICY IF EXISTS "Users can manage interactions in own tenant" ON public.interactions;
CREATE POLICY "Users can manage interactions in own tenant"
    ON public.interactions
    FOR ALL
    TO authenticated
    USING (tenant_id = public.get_auth_tenant_id())
    WITH CHECK (tenant_id = public.get_auth_tenant_id());

REVOKE ALL ON TABLE public.capture_events FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.capture_events TO authenticated;
GRANT ALL ON TABLE public.capture_events TO service_role, postgres;
DROP POLICY IF EXISTS "Users can manage capture_events in own tenant" ON public.capture_events;
CREATE POLICY "Users can manage capture_events in own tenant"
    ON public.capture_events
    FOR ALL
    TO authenticated
    USING (tenant_id = public.get_auth_tenant_id())
    WITH CHECK (tenant_id = public.get_auth_tenant_id());

-- capture_proposals: service_role writes ONLY; authenticated users have tenant-scoped SELECT only
ALTER TABLE public.capture_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capture_proposals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.capture_proposals FROM anon, authenticated, public;
GRANT SELECT ON TABLE public.capture_proposals TO authenticated;
GRANT ALL ON TABLE public.capture_proposals TO service_role, postgres;
DROP POLICY IF EXISTS "Users can manage capture_proposals in own tenant" ON public.capture_proposals;
DROP POLICY IF EXISTS "Users can view capture_proposals in own tenant" ON public.capture_proposals;
CREATE POLICY "Users can view capture_proposals in own tenant"
    ON public.capture_proposals
    FOR SELECT
    TO authenticated
    USING (tenant_id = public.get_auth_tenant_id());

ALTER TABLE public.capture_feedback
    ALTER COLUMN tenant_id SET NOT NULL,
    ALTER COLUMN capture_proposal_id SET NOT NULL;

REVOKE ALL ON TABLE public.capture_feedback FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.capture_feedback TO authenticated;
GRANT ALL ON TABLE public.capture_feedback TO service_role, postgres;
DROP POLICY IF EXISTS "Users can manage capture_feedback in own tenant" ON public.capture_feedback;
CREATE POLICY "Users can manage capture_feedback in own tenant"
    ON public.capture_feedback
    FOR ALL
    TO authenticated
    USING (tenant_id = public.get_auth_tenant_id())
    WITH CHECK (tenant_id = public.get_auth_tenant_id());

-- ai_audit_logs: service_role writes ONLY; authenticated users have tenant-scoped SELECT only
ALTER TABLE public.ai_audit_logs
    ALTER COLUMN tenant_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ai_audit_logs_tenant_created
    ON public.ai_audit_logs (tenant_id, created_at DESC);

ALTER TABLE public.ai_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_audit_logs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ai_audit_logs FROM anon, authenticated, public;
GRANT SELECT ON TABLE public.ai_audit_logs TO authenticated;
GRANT ALL ON TABLE public.ai_audit_logs TO service_role, postgres;
DROP POLICY IF EXISTS "Users can view ai_audit_logs in own tenant" ON public.ai_audit_logs;
DROP POLICY IF EXISTS "Users can append ai_audit_logs in own tenant" ON public.ai_audit_logs;
CREATE POLICY "Users can view ai_audit_logs in own tenant"
    ON public.ai_audit_logs
    FOR SELECT
    TO authenticated
    USING (tenant_id = public.get_auth_tenant_id());

ALTER TABLE public.sync_jobs
    ALTER COLUMN tenant_id SET NOT NULL;

REVOKE ALL ON TABLE public.sync_jobs FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sync_jobs TO authenticated;
GRANT ALL ON TABLE public.sync_jobs TO service_role, postgres;
DROP POLICY IF EXISTS "Users can manage sync_jobs in own tenant" ON public.sync_jobs;
CREATE POLICY "Users can manage sync_jobs in own tenant"
    ON public.sync_jobs
    FOR ALL
    TO authenticated
    USING (tenant_id = public.get_auth_tenant_id())
    WITH CHECK (tenant_id = public.get_auth_tenant_id());

-- ============================================================================
-- 3. CAPTURE, UNDO & STRUCTURED RELATIONSHIP CONTEXT ALIGNMENT
-- ============================================================================
ALTER TABLE public.capture_events
    ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE public.capture_events
    ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
    ADD COLUMN IF NOT EXISTS tokens_used INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS llm_cost NUMERIC(10,6) NOT NULL DEFAULT 0.0,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS uq_capture_events_tenant_idempotency
    ON public.capture_events (tenant_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

DROP TRIGGER IF EXISTS update_capture_events_modtime ON public.capture_events;
CREATE TRIGGER update_capture_events_modtime
    BEFORE UPDATE ON public.capture_events
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.capture_proposals
    ADD COLUMN IF NOT EXISTS proposal_index INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS uq_capture_proposals_event_ordinal
    ON public.capture_proposals (capture_event_id, proposal_index)
    WHERE proposal_index IS NOT NULL;

-- Defense-in-depth BEFORE UPDATE guard on capture_proposals:
-- 1) Non-privileged roles cannot mutate provenance, leave superseded, set system-only statuses,
--    or violate terminal-state transitions (even if UPDATE were ever temporarily granted).
-- 2) service_role may revive superseded -> pending during worker retry recovery,
--    but cannot directly commit or decide a superseded proposal (ERRCODE 23514).
-- 3) postgres / supabase_admin retain unrestricted administrative/RPC recovery authority.
CREATE OR REPLACE FUNCTION public.enforce_capture_proposal_transitions()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        IF NEW.id IS DISTINCT FROM OLD.id
           OR NEW.capture_event_id IS DISTINCT FROM OLD.capture_event_id
           OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
           OR NEW.proposal_index IS DISTINCT FROM OLD.proposal_index
           OR NEW.proposal_type IS DISTINCT FROM OLD.proposal_type
           OR NEW.proposed_data IS DISTINCT FROM OLD.proposed_data
           OR NEW.confidence IS DISTINCT FROM OLD.confidence
           OR NEW.confidence_reasons IS DISTINCT FROM OLD.confidence_reasons
           OR NEW.source_context IS DISTINCT FROM OLD.source_context
           OR NEW.human_summary IS DISTINCT FROM OLD.human_summary
           OR NEW.created_at IS DISTINCT FROM OLD.created_at
        THEN
            RAISE EXCEPTION 'Forbidden: immutable capture_proposals provenance columns cannot be modified by role %', current_user
                USING ERRCODE = '42501';
        END IF;

        IF OLD.status = 'superseded'::public.proposal_status THEN
            RAISE EXCEPTION 'Forbidden: superseded proposal (%) cannot be modified or committed by role %', OLD.id, current_user
                USING ERRCODE = '42501';
        END IF;

        IF OLD.status IN (
            'rejected'::public.proposal_status,
            'undone'::public.proposal_status
        ) THEN
            RAISE EXCEPTION 'Forbidden: terminal proposal status (%) cannot be modified by role %', OLD.status, current_user
                USING ERRCODE = '42501';
        END IF;

        IF OLD.status IN (
            'accepted'::public.proposal_status,
            'edited'::public.proposal_status,
            'auto_accepted'::public.proposal_status
        ) AND NEW.status IS DISTINCT FROM 'undone'::public.proposal_status THEN
            RAISE EXCEPTION 'Forbidden: committed proposal status (%) may only transition to undone, not %, by role %', OLD.status, NEW.status, current_user
                USING ERRCODE = '42501';
        END IF;

        IF NEW.status IS DISTINCT FROM OLD.status THEN
            IF NEW.status IN (
                'superseded'::public.proposal_status,
                'auto_accepted'::public.proposal_status
            ) THEN
                RAISE EXCEPTION 'Forbidden: system-only proposal status (%) cannot be set by role %', NEW.status, current_user
                    USING ERRCODE = '42501';
            END IF;

            IF OLD.status IN (
                'pending'::public.proposal_status,
                'failed'::public.proposal_status
            ) AND NEW.status NOT IN (
                'pending'::public.proposal_status,
                'accepted'::public.proposal_status,
                'edited'::public.proposal_status,
                'rejected'::public.proposal_status,
                'failed'::public.proposal_status
            ) THEN
                RAISE EXCEPTION 'Forbidden: invalid proposal status transition % -> % by role %', OLD.status, NEW.status, current_user
                    USING ERRCODE = '42501';
            END IF;
        END IF;
    ELSIF current_user = 'service_role' THEN
        IF OLD.status = 'superseded'::public.proposal_status
           AND NEW.status IS DISTINCT FROM 'superseded'::public.proposal_status
           AND NEW.status IS DISTINCT FROM 'pending'::public.proposal_status
        THEN
            RAISE EXCEPTION 'Invalid transition: superseded proposal (%) cannot transition directly to %', OLD.id, NEW.status
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_capture_proposals_transitions ON public.capture_proposals;
CREATE TRIGGER trg_capture_proposals_transitions
    BEFORE UPDATE ON public.capture_proposals
    FOR EACH ROW EXECUTE FUNCTION public.enforce_capture_proposal_transitions();

ALTER TABLE public.deals
    ADD COLUMN IF NOT EXISTS capture_event_id UUID REFERENCES public.capture_events(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_deals_capture_event
    ON public.deals (capture_event_id)
    WHERE capture_event_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.relationship_contexts (
    id UUID PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    contact_id UUID NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
    health TEXT NOT NULL DEFAULT 'Stable',
    relationship_score NUMERIC(5,2)
        CHECK (relationship_score IS NULL OR (relationship_score >= 0 AND relationship_score <= 100)),
    trend TEXT,
    champion TEXT,
    decision_maker TEXT,
    known_risks TEXT,
    known_opportunities TEXT,
    strategic_notes TEXT,
    next_steps TEXT,
    workspace_summary TEXT,
    lead_intelligence JSONB NOT NULL DEFAULT '{}'::jsonb,
    email_draft TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT relationship_contexts_contact_id_uq UNIQUE (contact_id)
);

CREATE INDEX IF NOT EXISTS idx_relationship_contexts_tenant
    ON public.relationship_contexts (tenant_id, updated_at DESC);

CREATE OR REPLACE FUNCTION public.enforce_relationship_context_same_tenant()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.contacts c
        WHERE c.id = NEW.contact_id
          AND c.tenant_id = NEW.tenant_id
    ) THEN
        RAISE EXCEPTION 'relationship_contexts.contact_id (%) does not belong to tenant_id (%)', NEW.contact_id, NEW.tenant_id
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_relationship_context_same_tenant() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_relationship_context_same_tenant() TO service_role, postgres;

DROP TRIGGER IF EXISTS trg_relationship_contexts_same_tenant ON public.relationship_contexts;
CREATE TRIGGER trg_relationship_contexts_same_tenant
    BEFORE INSERT OR UPDATE ON public.relationship_contexts
    FOR EACH ROW EXECUTE FUNCTION public.enforce_relationship_context_same_tenant();

DROP TRIGGER IF EXISTS update_relationship_contexts_modtime ON public.relationship_contexts;
CREATE TRIGGER update_relationship_contexts_modtime
    BEFORE UPDATE ON public.relationship_contexts
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.relationship_contexts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.relationship_contexts FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.relationship_contexts TO authenticated;
GRANT ALL ON TABLE public.relationship_contexts TO service_role, postgres;

DROP POLICY IF EXISTS "Users can manage relationship_contexts in own tenant" ON public.relationship_contexts;
CREATE POLICY "Users can manage relationship_contexts in own tenant"
    ON public.relationship_contexts
    FOR ALL
    TO authenticated
    USING (tenant_id = public.get_auth_tenant_id())
    WITH CHECK (tenant_id = public.get_auth_tenant_id());

-- ============================================================================
-- 4. API KEYS HARDENING (Hash-only storage, optional same-tenant user_id)
-- ============================================================================
ALTER TABLE public.api_keys
    ALTER COLUMN tenant_id SET NOT NULL;

ALTER TABLE public.api_keys
    ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT 'default',
    ADD COLUMN IF NOT EXISTS key_hash TEXT,
    ADD COLUMN IF NOT EXISTS key_prefix TEXT,
    ADD COLUMN IF NOT EXISTS scopes TEXT[] NOT NULL DEFAULT ARRAY['ingest:write']::TEXT[],
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'api_keys'
          AND column_name = 'key'
    ) THEN
        EXECUTE $sql$
            UPDATE public.api_keys
            SET key_hash = pg_catalog.encode(
                    pg_catalog.sha256(pg_catalog.convert_to(key, 'UTF8')),
                    'hex'
                ),
                key_prefix = LEFT(key, 12)
            WHERE key_hash IS NULL AND key IS NOT NULL
        $sql$;

        ALTER TABLE public.api_keys DROP COLUMN key;
    END IF;
END $$;

ALTER TABLE public.api_keys
    ALTER COLUMN key_hash SET NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'api_keys_key_hash_key'
          AND conrelid = 'public.api_keys'::regclass
    ) THEN
        ALTER TABLE public.api_keys
            ADD CONSTRAINT api_keys_key_hash_key UNIQUE (key_hash);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'api_keys_key_hash_format_chk'
          AND conrelid = 'public.api_keys'::regclass
    ) THEN
        ALTER TABLE public.api_keys
            ADD CONSTRAINT api_keys_key_hash_format_chk
            CHECK (key_hash ~ '^[0-9a-f]{64}$');
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.enforce_api_key_user_same_tenant()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NEW.user_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.users u
            WHERE u.id = NEW.user_id
              AND u.tenant_id = NEW.tenant_id
        ) THEN
            RAISE EXCEPTION 'api_keys.user_id (%) does not belong to tenant_id (%)', NEW.user_id, NEW.tenant_id
                USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_api_key_user_same_tenant() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_api_key_user_same_tenant() TO service_role, postgres;

DROP TRIGGER IF EXISTS trg_api_keys_user_same_tenant ON public.api_keys;
CREATE TRIGGER trg_api_keys_user_same_tenant
    BEFORE INSERT OR UPDATE ON public.api_keys
    FOR EACH ROW EXECUTE FUNCTION public.enforce_api_key_user_same_tenant();

DROP TRIGGER IF EXISTS update_api_keys_modtime ON public.api_keys;
CREATE TRIGGER update_api_keys_modtime
    BEFORE UPDATE ON public.api_keys
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_keys FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Tenant isolation for api_keys" ON public.api_keys;
DROP POLICY IF EXISTS "Admins can manage api_keys" ON public.api_keys;

REVOKE ALL ON TABLE public.api_keys FROM anon, authenticated, public;
GRANT ALL ON TABLE public.api_keys TO service_role, postgres;

-- ============================================================================
-- 5. OAUTH CONNECTIONS & REMAINING 0004/0005 TABLES LOCKDOWN
-- ============================================================================
ALTER TABLE public.integration_connections
    ALTER COLUMN tenant_id SET NOT NULL;

ALTER TABLE public.integration_connections
    DROP COLUMN IF EXISTS access_token,
    DROP COLUMN IF EXISTS refresh_token,
    ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS account_email TEXT,
    ADD COLUMN IF NOT EXISTS scopes TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
    ADD COLUMN IF NOT EXISTS token_expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS sync_cursor TEXT,
    ADD COLUMN IF NOT EXISTS sync_cursors JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS uq_integration_connections_tenant_provider
    ON public.integration_connections (tenant_id, provider);

CREATE OR REPLACE FUNCTION public.enforce_integration_connection_user_same_tenant()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NEW.user_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.users u
            WHERE u.id = NEW.user_id
              AND u.tenant_id = NEW.tenant_id
        ) THEN
            RAISE EXCEPTION 'integration_connections.user_id (%) does not belong to tenant_id (%)', NEW.user_id, NEW.tenant_id
                USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_integration_connection_user_same_tenant() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_integration_connection_user_same_tenant() TO service_role, postgres;

DROP TRIGGER IF EXISTS trg_integration_connections_user_same_tenant ON public.integration_connections;
CREATE TRIGGER trg_integration_connections_user_same_tenant
    BEFORE INSERT OR UPDATE ON public.integration_connections
    FOR EACH ROW EXECUTE FUNCTION public.enforce_integration_connection_user_same_tenant();

DROP TRIGGER IF EXISTS update_integration_connections_modtime ON public.integration_connections;
CREATE TRIGGER update_integration_connections_modtime
    BEFORE UPDATE ON public.integration_connections
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.integration_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_connections FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Tenant isolation for integration_connections" ON public.integration_connections;
DROP POLICY IF EXISTS "Tenant select integration_connections" ON public.integration_connections;
DROP POLICY IF EXISTS "Tenant update non_secret integration_connections" ON public.integration_connections;
DROP POLICY IF EXISTS "Tenant delete own integration_connections" ON public.integration_connections;

REVOKE ALL ON TABLE public.integration_connections FROM anon, authenticated, public;

GRANT SELECT (
    id,
    tenant_id,
    user_id,
    provider,
    mode,
    status,
    account_email,
    scopes,
    token_expires_at,
    last_synced_at,
    created_at,
    updated_at
) ON TABLE public.integration_connections TO authenticated;

GRANT ALL ON TABLE public.integration_connections TO service_role, postgres;

CREATE POLICY "Tenant select integration_connections"
    ON public.integration_connections
    FOR SELECT
    TO authenticated
    USING (tenant_id = public.get_auth_tenant_id());

-- Lock down audit_logs (service_role only)
CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_created
    ON public.audit_logs (tenant_id, created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.audit_logs FROM anon, authenticated, public;
GRANT ALL ON TABLE public.audit_logs TO service_role, postgres;

-- Lock down rate_limit_overrides (service_role only)
ALTER TABLE public.rate_limit_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limit_overrides FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rate_limit_overrides FROM anon, authenticated, public;
GRANT ALL ON TABLE public.rate_limit_overrides TO service_role, postgres;

-- Lock down background_jobs (authenticated SELECT own tenant only; service_role mutates)
ALTER TABLE public.background_jobs
    ALTER COLUMN tenant_id SET NOT NULL;

ALTER TABLE public.background_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.background_jobs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.background_jobs FROM anon, authenticated, public;
GRANT SELECT ON TABLE public.background_jobs TO authenticated;
GRANT ALL ON TABLE public.background_jobs TO service_role, postgres;

DROP POLICY IF EXISTS "Users can view background_jobs in own tenant" ON public.background_jobs;
CREATE POLICY "Users can view background_jobs in own tenant"
    ON public.background_jobs
    FOR SELECT
    TO authenticated
    USING (tenant_id = public.get_auth_tenant_id());

-- Lock down feature_flags (authenticated read-only; service_role mutates)
ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feature_flags FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.feature_flags FROM anon, authenticated, public;
GRANT SELECT ON TABLE public.feature_flags TO authenticated;
GRANT ALL ON TABLE public.feature_flags TO service_role, postgres;

DROP POLICY IF EXISTS "Authenticated users can view feature_flags" ON public.feature_flags;
CREATE POLICY "Authenticated users can view feature_flags"
    ON public.feature_flags
    FOR SELECT
    TO authenticated
    USING (TRUE);

-- ============================================================================
-- 6. DURABLE INCOMING EVENTS QUEUE (service_role only, lease-fenced)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.incoming_events (
    id UUID PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    source TEXT NOT NULL,
    event_type TEXT NOT NULL,
    external_id TEXT NOT NULL,
    idempotency_key TEXT NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL,
    schema_version TEXT NOT NULL DEFAULT '1.0',
    producer JSONB NOT NULL DEFAULT '{}'::jsonb,
    raw_payload JSONB NOT NULL,
    raw_extraction JSONB,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'dead_letter')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
    next_retry_at TIMESTAMPTZ,
    last_error TEXT,
    worker_id TEXT,
    lease_token UUID,
    lease_expires_at TIMESTAMPTZ,
    capture_event_id UUID REFERENCES public.capture_events(id) ON DELETE SET NULL,
    processed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT incoming_events_tenant_idempotency_uq UNIQUE (tenant_id, idempotency_key),
    CONSTRAINT incoming_events_tenant_source_external_uq UNIQUE (tenant_id, source, external_id),
    CONSTRAINT incoming_events_processing_lease_chk
        CHECK (status <> 'processing' OR (lease_token IS NOT NULL AND lease_expires_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_incoming_events_claimable
    ON public.incoming_events (status, next_retry_at, lease_expires_at, created_at)
    WHERE status IN ('pending', 'failed', 'processing');

CREATE INDEX IF NOT EXISTS idx_incoming_events_tenant_created
    ON public.incoming_events (tenant_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.enforce_incoming_event_user_same_tenant()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NEW.user_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.users u
            WHERE u.id = NEW.user_id
              AND u.tenant_id = NEW.tenant_id
        ) THEN
            RAISE EXCEPTION 'incoming_events.user_id (%) does not belong to tenant_id (%)', NEW.user_id, NEW.tenant_id
                USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_incoming_event_user_same_tenant() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_incoming_event_user_same_tenant() TO service_role, postgres;

DROP TRIGGER IF EXISTS trg_incoming_events_user_same_tenant ON public.incoming_events;
CREATE TRIGGER trg_incoming_events_user_same_tenant
    BEFORE INSERT OR UPDATE ON public.incoming_events
    FOR EACH ROW EXECUTE FUNCTION public.enforce_incoming_event_user_same_tenant();

DROP TRIGGER IF EXISTS update_incoming_events_modtime ON public.incoming_events;
CREATE TRIGGER update_incoming_events_modtime
    BEFORE UPDATE ON public.incoming_events
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.incoming_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incoming_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Tenant isolation for incoming_events" ON public.incoming_events;

REVOKE ALL ON TABLE public.incoming_events FROM anon, authenticated, public;
GRANT ALL ON TABLE public.incoming_events TO service_role, postgres;

-- ============================================================================
-- 7. ATOMIC INGESTION & LEASE-FENCED WORKER RPCs (service_role only)
-- ============================================================================

-- 7.1 Deterministic Idempotent Ingestion RPC
-- Uses two separate 64-bit advisory locks (idempotency_key + external_id)
-- acquired in strictly ascending numeric order to prevent deadlocks and
-- serialize concurrent collisions across both uniqueness constraints.
CREATE OR REPLACE FUNCTION public.ingest_incoming_event(
    p_tenant_id UUID,
    p_user_id UUID,
    p_source TEXT,
    p_event_type TEXT,
    p_external_id TEXT,
    p_idempotency_key TEXT,
    p_occurred_at TIMESTAMPTZ,
    p_schema_version TEXT,
    p_producer JSONB,
    p_raw_payload JSONB,
    p_max_attempts INTEGER DEFAULT 5
)
RETURNS TABLE (
    event_id UUID,
    event_status TEXT,
    is_duplicate BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_lock_idem BIGINT;
    v_lock_ext BIGINT;
    v_idem_row public.incoming_events%ROWTYPE;
    v_ext_row public.incoming_events%ROWTYPE;
    v_has_idem BOOLEAN := FALSE;
    v_has_ext BOOLEAN := FALSE;
    v_id UUID;
    v_status TEXT;
BEGIN
    IF p_tenant_id IS NULL
       OR NULLIF(BTRIM(p_source), '') IS NULL
       OR NULLIF(BTRIM(p_event_type), '') IS NULL
       OR NULLIF(BTRIM(p_external_id), '') IS NULL
       OR NULLIF(BTRIM(p_idempotency_key), '') IS NULL
       OR p_occurred_at IS NULL
       OR p_raw_payload IS NULL
    THEN
        RAISE EXCEPTION 'Missing required event ingestion fields'
            USING ERRCODE = '22023';
    END IF;

    v_lock_idem := pg_catalog.hashtextextended(
        'ie:idem:' || p_tenant_id::text || ':' || p_idempotency_key,
        0
    );
    v_lock_ext := pg_catalog.hashtextextended(
        'ie:ext:' || p_tenant_id::text || ':' || p_source || ':' || p_external_id,
        0
    );

    IF v_lock_idem < v_lock_ext THEN
        PERFORM pg_catalog.pg_advisory_xact_lock(v_lock_idem);
        PERFORM pg_catalog.pg_advisory_xact_lock(v_lock_ext);
    ELSIF v_lock_ext < v_lock_idem THEN
        PERFORM pg_catalog.pg_advisory_xact_lock(v_lock_ext);
        PERFORM pg_catalog.pg_advisory_xact_lock(v_lock_idem);
    ELSE
        PERFORM pg_catalog.pg_advisory_xact_lock(v_lock_idem);
    END IF;

    SELECT * INTO v_idem_row
    FROM public.incoming_events ie
    WHERE ie.tenant_id = p_tenant_id
      AND ie.idempotency_key = p_idempotency_key;
    v_has_idem := FOUND;

    SELECT * INTO v_ext_row
    FROM public.incoming_events ie
    WHERE ie.tenant_id = p_tenant_id
      AND ie.source = p_source
      AND ie.external_id = p_external_id;
    v_has_ext := FOUND;

    IF v_has_idem AND v_has_ext THEN
        IF v_idem_row.id <> v_ext_row.id THEN
            RAISE EXCEPTION 'Idempotency conflict: idempotency_key (%) and (source=%, external_id=%) resolve to different events (% vs %)',
                p_idempotency_key, p_source, p_external_id, v_idem_row.id, v_ext_row.id
                USING ERRCODE = '23505';
        END IF;
        RETURN QUERY SELECT v_idem_row.id, v_idem_row.status, TRUE;
        RETURN;
    ELSIF v_has_idem AND NOT v_has_ext THEN
        RAISE EXCEPTION 'Idempotency conflict: idempotency_key (%) is already bound to (source=%, external_id=%)',
            p_idempotency_key, v_idem_row.source, v_idem_row.external_id
            USING ERRCODE = '23505';
    ELSIF v_has_ext AND NOT v_has_idem THEN
        RETURN QUERY SELECT v_ext_row.id, v_ext_row.status, TRUE;
        RETURN;
    END IF;

    INSERT INTO public.incoming_events (
        tenant_id, user_id, source, event_type, external_id,
        idempotency_key, occurred_at, schema_version, producer,
        raw_payload, status, max_attempts
    )
    VALUES (
        p_tenant_id, p_user_id, p_source, p_event_type, p_external_id,
        p_idempotency_key, p_occurred_at, COALESCE(p_schema_version, '1.0'),
        COALESCE(p_producer, '{}'::jsonb), p_raw_payload, 'pending',
        GREATEST(COALESCE(p_max_attempts, 5), 1)
    )
    RETURNING id, status INTO v_id, v_status;

    RETURN QUERY SELECT v_id, v_status, FALSE;
EXCEPTION
    WHEN unique_violation THEN
        SELECT * INTO v_idem_row
        FROM public.incoming_events ie
        WHERE ie.tenant_id = p_tenant_id
          AND ie.idempotency_key = p_idempotency_key;
        v_has_idem := FOUND;

        SELECT * INTO v_ext_row
        FROM public.incoming_events ie
        WHERE ie.tenant_id = p_tenant_id
          AND ie.source = p_source
          AND ie.external_id = p_external_id;
        v_has_ext := FOUND;

        IF v_has_idem AND v_has_ext AND v_idem_row.id = v_ext_row.id THEN
            RETURN QUERY SELECT v_idem_row.id, v_idem_row.status, TRUE;
            RETURN;
        ELSIF v_has_ext AND NOT v_has_idem THEN
            RETURN QUERY SELECT v_ext_row.id, v_ext_row.status, TRUE;
            RETURN;
        END IF;

        RAISE EXCEPTION 'Idempotency conflict on unique constraint for tenant %', p_tenant_id
            USING ERRCODE = '23505';
END;
$$;

-- 7.2 Lease-Fenced Claim RPC (with abandoned-event recovery & dead-letter cap)
CREATE OR REPLACE FUNCTION public.claim_due_incoming_events(
    p_worker_id TEXT,
    p_batch_size INTEGER DEFAULT 10,
    p_lease_seconds INTEGER DEFAULT 120
)
RETURNS SETOF public.incoming_events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_batch INTEGER;
    v_lease_secs INTEGER;
BEGIN
    IF NULLIF(BTRIM(p_worker_id), '') IS NULL THEN
        RAISE EXCEPTION 'claim_due_incoming_events requires a non-empty worker_id'
            USING ERRCODE = '22023';
    END IF;

    v_batch := LEAST(GREATEST(COALESCE(p_batch_size, 10), 1), 100);
    v_lease_secs := LEAST(GREATEST(COALESCE(p_lease_seconds, 120), 15), 3600);

    WITH expired_max AS (
        SELECT id
        FROM public.incoming_events
        WHERE status = 'processing'
          AND lease_expires_at <= NOW()
          AND attempts >= max_attempts
        FOR UPDATE SKIP LOCKED
    )
    UPDATE public.incoming_events ie
    SET status = 'dead_letter',
        last_error = LEFT(COALESCE(ie.last_error, '') || ' [Lease expired at max_attempts]', 4000),
        worker_id = NULL,
        lease_token = NULL,
        lease_expires_at = NULL,
        next_retry_at = NULL,
        updated_at = NOW()
    FROM expired_max
    WHERE ie.id = expired_max.id;

    RETURN QUERY
    WITH due AS (
        SELECT id
        FROM public.incoming_events
        WHERE (
            status = 'pending'
            OR (status = 'failed' AND (next_retry_at IS NULL OR next_retry_at <= NOW()))
            OR (status = 'processing' AND lease_expires_at <= NOW())
        )
        AND attempts < max_attempts
        ORDER BY created_at ASC
        LIMIT v_batch
        FOR UPDATE SKIP LOCKED
    )
    UPDATE public.incoming_events ie
    SET status = 'processing',
        attempts = ie.attempts + 1,
        worker_id = p_worker_id,
        lease_token = pg_catalog.gen_random_uuid(),
        lease_expires_at = NOW() + pg_catalog.make_interval(secs => v_lease_secs),
        updated_at = NOW()
    FROM due
    WHERE ie.id = due.id
    RETURNING ie.*;
END;
$$;

-- 7.3 Lease Heartbeat Renewal RPC
CREATE OR REPLACE FUNCTION public.renew_incoming_event_lease(
    p_event_id UUID,
    p_lease_token UUID,
    p_lease_seconds INTEGER DEFAULT 120
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_updated INTEGER;
    v_lease_secs INTEGER;
BEGIN
    IF p_event_id IS NULL OR p_lease_token IS NULL THEN
        RETURN FALSE;
    END IF;

    v_lease_secs := LEAST(GREATEST(COALESCE(p_lease_seconds, 120), 15), 3600);

    UPDATE public.incoming_events
    SET lease_expires_at = NOW() + pg_catalog.make_interval(secs => v_lease_secs),
        updated_at = NOW()
    WHERE id = p_event_id
      AND status = 'processing'
      AND lease_token = p_lease_token
      AND lease_expires_at > NOW();

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RETURN v_updated = 1;
END;
$$;

-- 7.4 Atomic Capture-Event Creation & Linking RPC (Lease-Fenced)
CREATE OR REPLACE FUNCTION public.ensure_incoming_event_capture(
    p_event_id UUID,
    p_lease_token UUID,
    p_input_type TEXT,
    p_capture_source TEXT,
    p_raw_content TEXT,
    p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_ie public.incoming_events%ROWTYPE;
    v_capture_id UUID;
    v_input_enum public.capture_input_type;
    v_source_enum public.capture_source;
BEGIN
    IF p_event_id IS NULL OR p_lease_token IS NULL OR p_raw_content IS NULL THEN
        RAISE EXCEPTION 'ensure_incoming_event_capture requires non-null event_id, lease_token, and raw_content'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_ie
    FROM public.incoming_events
    WHERE id = p_event_id
      AND status = 'processing'
      AND lease_token = p_lease_token
      AND lease_expires_at > NOW()
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    IF v_ie.capture_event_id IS NOT NULL THEN
        RETURN v_ie.capture_event_id;
    END IF;

    v_input_enum := CASE
        WHEN p_input_type IN (
            'typed_note', 'meeting_transcript', 'email', 'chat_export',
            'voice_transcript', 'pdf_document', 'screenshot', 'calendar_event', 'api_webhook'
        ) THEN p_input_type::public.capture_input_type
        ELSE 'api_webhook'::public.capture_input_type
    END;

    v_source_enum := CASE
        WHEN p_capture_source IN (
            'webapp', 'browser_extension', 'meet_extension',
            'email_forward', 'api', 'share_sheet', 'import'
        ) THEN p_capture_source::public.capture_source
        ELSE 'api'::public.capture_source
    END;

    INSERT INTO public.capture_events (
        tenant_id,
        user_id,
        input_type,
        source,
        raw_content,
        metadata,
        status,
        idempotency_key
    )
    VALUES (
        v_ie.tenant_id,
        v_ie.user_id,
        v_input_enum,
        v_source_enum,
        p_raw_content,
        COALESCE(p_metadata, '{}'::jsonb),
        'pending',
        'incoming_event:' || v_ie.id::text
    )
    ON CONFLICT (tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL
    DO UPDATE SET updated_at = NOW()
    RETURNING id INTO v_capture_id;

    UPDATE public.incoming_events
    SET capture_event_id = v_capture_id,
        updated_at = NOW()
    WHERE id = p_event_id
      AND status = 'processing'
      AND lease_token = p_lease_token
      AND lease_expires_at > NOW();

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Lease lost while linking capture_event'
            USING ERRCODE = '40001';
    END IF;

    RETURN v_capture_id;
END;
$$;

-- 7.5 Fenced Extraction Checkpoint RPC
CREATE OR REPLACE FUNCTION public.record_incoming_event_extraction(
    p_event_id UUID,
    p_lease_token UUID,
    p_raw_extraction JSONB
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_updated INTEGER;
BEGIN
    IF p_event_id IS NULL OR p_lease_token IS NULL OR p_raw_extraction IS NULL THEN
        RAISE EXCEPTION 'record_incoming_event_extraction requires non-null event_id, lease_token, and raw_extraction'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.incoming_events
    SET raw_extraction = p_raw_extraction,
        updated_at = NOW()
    WHERE id = p_event_id
      AND status = 'processing'
      AND lease_token = p_lease_token
      AND lease_expires_at > NOW();

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RETURN v_updated = 1;
END;
$$;

-- 7.6 Fenced Completion & Non-Destructive Ordinal Proposal Upsert RPC
-- Preserves UUIDs, capture_feedback rows, and user-decided proposals.
-- Marks any trailing pending proposals (proposal_index > new_count) as 'superseded'.
CREATE OR REPLACE FUNCTION public.complete_incoming_event_with_proposals(
    p_event_id UUID,
    p_lease_token UUID,
    p_resolved_contact_id UUID,
    p_resolved_contact_name TEXT,
    p_tokens_used INTEGER,
    p_llm_cost NUMERIC,
    p_proposals JSONB
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_ie public.incoming_events%ROWTYPE;
    v_item JSONB;
    v_idx INTEGER;
    v_new_count INTEGER := 0;
    v_prop_type public.proposal_type;
    v_confidence NUMERIC(3,2);
BEGIN
    IF p_event_id IS NULL OR p_lease_token IS NULL THEN
        RETURN FALSE;
    END IF;

    SELECT *
    INTO v_ie
    FROM public.incoming_events
    WHERE id = p_event_id
      AND status = 'processing'
      AND lease_token = p_lease_token
      AND lease_expires_at > NOW()
    FOR UPDATE;

    IF NOT FOUND OR v_ie.capture_event_id IS NULL THEN
        RETURN FALSE;
    END IF;

    IF p_resolved_contact_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.contacts c
            WHERE c.id = p_resolved_contact_id
              AND c.tenant_id = v_ie.tenant_id
        ) THEN
            RAISE EXCEPTION 'resolved_contact_id (%) does not belong to tenant (%)', p_resolved_contact_id, v_ie.tenant_id
                USING ERRCODE = '23514';
        END IF;
    END IF;

    IF p_proposals IS NOT NULL AND pg_catalog.jsonb_typeof(p_proposals) = 'array' THEN
        v_new_count := pg_catalog.jsonb_array_length(p_proposals);

        FOR v_item, v_idx IN
            SELECT elem.value, elem.ordinality::integer
            FROM pg_catalog.jsonb_array_elements(p_proposals) WITH ORDINALITY AS elem(value, ordinality)
        LOOP
            v_prop_type := CASE
                WHEN (v_item ->> 'proposal_type') IN (
                    'create_memory', 'create_followup', 'create_deal', 'update_deal',
                    'create_contact', 'update_contact', 'merge_contact', 'log_interaction',
                    'competitor_mention', 'buying_signal', 'risk_flag'
                ) THEN (v_item ->> 'proposal_type')::public.proposal_type
                ELSE 'log_interaction'::public.proposal_type
            END;

            v_confidence := LEAST(
                GREATEST(
                    CASE
                        WHEN (v_item ->> 'confidence') ~ '^-?[0-9]+(\.[0-9]+)?$'
                        THEN (v_item ->> 'confidence')::numeric
                        ELSE 0.50
                    END,
                    0.00
                ),
                1.00
            )::numeric(3,2);

            INSERT INTO public.capture_proposals (
                capture_event_id,
                tenant_id,
                proposal_index,
                proposal_type,
                proposed_data,
                confidence,
                reasoning,
                human_summary,
                confidence_reasons,
                source_context,
                status
            )
            VALUES (
                v_ie.capture_event_id,
                v_ie.tenant_id,
                v_idx,
                v_prop_type,
                COALESCE(v_item -> 'proposed_data', '{}'::jsonb),
                v_confidence,
                COALESCE(v_item ->> 'reasoning', ''),
                COALESCE(v_item ->> 'human_summary', ''),
                COALESCE(v_item -> 'confidence_reasons', '[]'::jsonb),
                COALESCE(v_item -> 'source_context', '{}'::jsonb),
                'pending'::public.proposal_status
            )
            ON CONFLICT (capture_event_id, proposal_index) WHERE proposal_index IS NOT NULL
            DO UPDATE SET
                proposal_type = EXCLUDED.proposal_type,
                proposed_data = EXCLUDED.proposed_data,
                confidence = EXCLUDED.confidence,
                reasoning = EXCLUDED.reasoning,
                human_summary = EXCLUDED.human_summary,
                confidence_reasons = EXCLUDED.confidence_reasons,
                source_context = EXCLUDED.source_context,
                status = 'pending'::public.proposal_status,
                decided_at = NULL
            WHERE public.capture_proposals.status IN (
                'pending'::public.proposal_status,
                'superseded'::public.proposal_status
            );
        END LOOP;
    END IF;

    -- Supersede any trailing pending proposals when a retry produces fewer proposals
    -- (never deletes rows, never cascades capture_feedback, never touches user-decided rows)
    UPDATE public.capture_proposals
    SET status = 'superseded'::public.proposal_status,
        decided_at = NOW()
    WHERE capture_event_id = v_ie.capture_event_id
      AND tenant_id = v_ie.tenant_id
      AND status = 'pending'::public.proposal_status
      AND proposal_index IS NOT NULL
      AND proposal_index > v_new_count;

    UPDATE public.capture_events
    SET status = 'proposals_ready',
        processed_at = NOW(),
        resolved_contact_id = p_resolved_contact_id,
        resolved_contact_name = p_resolved_contact_name,
        tokens_used = GREATEST(COALESCE(p_tokens_used, 0), 0),
        llm_cost = GREATEST(COALESCE(p_llm_cost, 0.0), 0.0),
        updated_at = NOW()
    WHERE id = v_ie.capture_event_id
      AND tenant_id = v_ie.tenant_id
      AND status NOT IN ('committed', 'partially_committed', 'rejected', 'undone');

    UPDATE public.incoming_events
    SET status = 'completed',
        processed_at = NOW(),
        worker_id = NULL,
        lease_token = NULL,
        lease_expires_at = NULL,
        next_retry_at = NULL,
        updated_at = NOW()
    WHERE id = p_event_id
      AND status = 'processing'
      AND lease_token = p_lease_token
      AND lease_expires_at > NOW();

    RETURN FOUND;
END;
$$;

-- 7.7 Fenced Failure / Dead-Letter Transition RPC (Requires Unexpired Lease)
CREATE OR REPLACE FUNCTION public.fail_incoming_event(
    p_event_id UUID,
    p_lease_token UUID,
    p_error TEXT,
    p_backoff_seconds INTEGER DEFAULT 30
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_new_status TEXT;
    v_backoff_secs INTEGER;
BEGIN
    IF p_event_id IS NULL OR p_lease_token IS NULL THEN
        RETURN NULL;
    END IF;

    v_backoff_secs := LEAST(GREATEST(COALESCE(p_backoff_seconds, 30), 1), 86400);

    UPDATE public.incoming_events
    SET status = CASE
            WHEN attempts >= max_attempts THEN 'dead_letter'
            ELSE 'failed'
        END,
        last_error = LEFT(COALESCE(p_error, 'Unknown worker error'), 4000),
        next_retry_at = CASE
            WHEN attempts >= max_attempts THEN NULL
            ELSE NOW() + pg_catalog.make_interval(secs => v_backoff_secs)
        END,
        worker_id = NULL,
        lease_token = NULL,
        lease_expires_at = NULL,
        updated_at = NOW()
    WHERE id = p_event_id
      AND status = 'processing'
      AND lease_token = p_lease_token
      AND lease_expires_at > NOW()
    RETURNING status INTO v_new_status;

    RETURN v_new_status;
END;
$$;

-- 7.8 Admin Dead-Letter Replay RPC (SQL-level Admin Verification + Audit Log)
CREATE OR REPLACE FUNCTION public.admin_replay_dead_letter_event(
    p_event_id UUID,
    p_tenant_id UUID,
    p_admin_user_id UUID,
    p_reason TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_updated INTEGER;
BEGIN
    IF p_event_id IS NULL OR p_tenant_id IS NULL OR p_admin_user_id IS NULL THEN
        RAISE EXCEPTION 'admin_replay_dead_letter_event requires non-null event_id, tenant_id, and admin_user_id'
            USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.users u
        WHERE u.id = p_admin_user_id
          AND u.tenant_id = p_tenant_id
          AND u.is_admin = TRUE
    ) THEN
        RAISE EXCEPTION 'Unauthorized: user % is not an admin for tenant %', p_admin_user_id, p_tenant_id
            USING ERRCODE = '42501';
    END IF;

    UPDATE public.incoming_events
    SET status = 'pending',
        attempts = 0,
        max_attempts = GREATEST(max_attempts, 5),
        next_retry_at = NOW(),
        last_error = NULL,
        worker_id = NULL,
        lease_token = NULL,
        lease_expires_at = NULL,
        updated_at = NOW()
    WHERE id = p_event_id
      AND tenant_id = p_tenant_id
      AND status = 'dead_letter';

    GET DIAGNOSTICS v_updated = ROW_COUNT;

    IF v_updated = 1 THEN
        INSERT INTO public.audit_logs (
            tenant_id,
            user_id,
            action,
            entity_type,
            entity_id,
            details
        )
        VALUES (
            p_tenant_id,
            p_admin_user_id,
            'REPLAY_DEAD_LETTER_EVENT',
            'incoming_events',
            p_event_id::text,
            pg_catalog.jsonb_build_object(
                'reason', COALESCE(p_reason, 'manual_admin_replay'),
                'replayed_at', NOW()
            )
        );
        RETURN TRUE;
    END IF;

    RETURN FALSE;
END;
$$;

-- ============================================================================
-- 8. LOCK DOWN ALL INGESTION & WORKER RPCs TO service_role ONLY
-- ============================================================================
REVOKE ALL ON FUNCTION public.ingest_incoming_event(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, JSONB, JSONB, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_due_incoming_events(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.renew_incoming_event_lease(UUID, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ensure_incoming_event_capture(UUID, UUID, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_incoming_event_extraction(UUID, UUID, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_incoming_event_with_proposals(UUID, UUID, UUID, TEXT, INTEGER, NUMERIC, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_incoming_event(UUID, UUID, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_replay_dead_letter_event(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.ingest_incoming_event(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, JSONB, JSONB, INTEGER) TO service_role, postgres;
GRANT EXECUTE ON FUNCTION public.claim_due_incoming_events(TEXT, INTEGER, INTEGER) TO service_role, postgres;
GRANT EXECUTE ON FUNCTION public.renew_incoming_event_lease(UUID, UUID, INTEGER) TO service_role, postgres;
GRANT EXECUTE ON FUNCTION public.ensure_incoming_event_capture(UUID, UUID, TEXT, TEXT, TEXT, JSONB) TO service_role, postgres;
GRANT EXECUTE ON FUNCTION public.record_incoming_event_extraction(UUID, UUID, JSONB) TO service_role, postgres;
GRANT EXECUTE ON FUNCTION public.complete_incoming_event_with_proposals(UUID, UUID, UUID, TEXT, INTEGER, NUMERIC, JSONB) TO service_role, postgres;
GRANT EXECUTE ON FUNCTION public.fail_incoming_event(UUID, UUID, TEXT, INTEGER) TO service_role, postgres;
GRANT EXECUTE ON FUNCTION public.admin_replay_dead_letter_event(UUID, UUID, UUID, TEXT) TO service_role, postgres;

COMMIT;

