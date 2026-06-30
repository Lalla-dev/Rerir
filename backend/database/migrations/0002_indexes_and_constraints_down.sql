-- Migration: 0002_indexes_and_constraints_down.sql
-- Description: Revert indexes and constraints from 0002.

DROP INDEX IF EXISTS unique_contact_per_tenant;
DROP INDEX IF EXISTS unique_email_per_tenant;
DROP INDEX IF EXISTS unique_company_per_tenant;
DROP INDEX IF EXISTS idx_contacts_canonical_name_trgm;
DROP INDEX IF EXISTS idx_contacts_tenant_id;
DROP INDEX IF EXISTS idx_contacts_company_id;
DROP INDEX IF EXISTS idx_deals_tenant_id;
DROP INDEX IF EXISTS idx_deals_contact_id;
DROP INDEX IF EXISTS idx_followups_tenant_id;
DROP INDEX IF EXISTS idx_followups_contact_id;
DROP INDEX IF EXISTS idx_interactions_tenant_id;
DROP INDEX IF EXISTS idx_interactions_contact_id;
DROP INDEX IF EXISTS idx_users_tenant_id;
