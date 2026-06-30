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
