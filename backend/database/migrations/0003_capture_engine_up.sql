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
