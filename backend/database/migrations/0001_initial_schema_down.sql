-- Migration: 0001_initial_schema_down.sql
-- Description: Revert the initial schema setup.

-- Drop Policies
DROP POLICY IF EXISTS "Users can manage interactions in own tenant" ON interactions;
DROP POLICY IF EXISTS "Users can manage followups in own tenant" ON followups;
DROP POLICY IF EXISTS "Users can manage deals in own tenant" ON deals;
DROP POLICY IF EXISTS "Users can manage contacts in own tenant" ON contacts;
DROP POLICY IF EXISTS "Users can manage companies in own tenant" ON companies;
DROP POLICY IF EXISTS "Users can update own profile" ON users;
DROP POLICY IF EXISTS "Users can view users in own tenant" ON users;
DROP POLICY IF EXISTS "Users can view own tenant" ON tenants;

-- Drop Tables (Order matters for foreign keys)
DROP TABLE IF EXISTS interactions;
DROP TABLE IF EXISTS followups;
DROP TABLE IF EXISTS deals;
DROP TABLE IF EXISTS contacts;
DROP TABLE IF EXISTS companies;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS tenants;

-- Drop Enums
DROP TYPE IF EXISTS interaction_type;
DROP TYPE IF EXISTS followup_status_type;
DROP TYPE IF EXISTS deal_stage_type;
