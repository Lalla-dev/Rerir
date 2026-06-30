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
