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
