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
