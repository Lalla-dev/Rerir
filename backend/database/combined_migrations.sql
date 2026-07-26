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

COMMIT;
