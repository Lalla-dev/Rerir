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

