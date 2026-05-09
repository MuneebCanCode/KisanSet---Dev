-- Agent Dashboard Schema Migration
-- Includes: agents, agent_farmer_mappings, agent_audit_log, agent_commissions,
--           commission_rate_config tables, farmers table modifications, indexes, RLS policies

-- ============================================================
-- Tables
-- ============================================================

-- Agents table
CREATE TABLE agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gmail_id TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  cnic_number TEXT UNIQUE NOT NULL,
  location_area TEXT NOT NULL,
  agent_type TEXT NOT NULL CHECK (agent_type IN ('shop_owner', 'field_officer', 'arhti', 'educated_villager', 'other')),
  status TEXT NOT NULL DEFAULT 'pending_approval'
    CHECK (status IN ('pending_approval', 'approved', 'suspended', 'rejected')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Agent-Farmer Mappings table
CREATE TABLE agent_farmer_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id),
  farmer_id UUID NOT NULL REFERENCES farmers(id),
  consent_given BOOLEAN NOT NULL DEFAULT false,
  consent_timestamp TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Partial unique index: a farmer can have only one active agent
CREATE UNIQUE INDEX idx_agent_farmer_mappings_active_farmer
  ON agent_farmer_mappings(farmer_id)
  WHERE status = 'active';

-- Agent Audit Log table
CREATE TABLE agent_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id),
  farmer_id UUID NOT NULL REFERENCES farmers(id),
  action_type TEXT NOT NULL
    CHECK (action_type IN ('verification', 'loan_disbursement', 'insurance_purchase', 'harvest_offering', 'settlement', 'farmer_onboarding', 'mapping_change')),
  reference_id UUID,
  details JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Agent Commissions table
CREATE TABLE agent_commissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id),
  farmer_id UUID NOT NULL REFERENCES farmers(id),
  operation_type TEXT NOT NULL
    CHECK (operation_type IN ('verification', 'loan_disbursement', 'insurance_purchase', 'harvest_offering', 'settlement')),
  reference_id UUID NOT NULL,
  amount_usdc NUMERIC(10,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'cancelled')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  paid_at TIMESTAMPTZ
);

-- Commission Rate Config table
CREATE TABLE commission_rate_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operation_type TEXT UNIQUE NOT NULL,
  rate_usdc NUMERIC(10,2) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  updated_by TEXT
);

-- ============================================================
-- Seed Commission Rate Config
-- ============================================================

INSERT INTO commission_rate_config (operation_type, rate_usdc) VALUES
  ('verification', 0.50),
  ('loan_disbursement', 1.00),
  ('insurance_purchase', 0.75),
  ('harvest_offering', 1.50),
  ('settlement', 2.00);

-- ============================================================
-- Farmers Table Modifications
-- ============================================================

-- Add cnic_number column (nullable) for agent-onboarded farmers
ALTER TABLE farmers ADD COLUMN cnic_number TEXT;

-- Partial unique index: CNIC must be unique where not null
CREATE UNIQUE INDEX idx_farmers_cnic_unique
  ON farmers(cnic_number)
  WHERE cnic_number IS NOT NULL;

-- Add onboarded_by_agent_id column (nullable FK to agents)
ALTER TABLE farmers ADD COLUMN onboarded_by_agent_id UUID REFERENCES agents(id);

-- Partial unique index: phone_number must be unique where not null
CREATE UNIQUE INDEX idx_farmers_phone_unique
  ON farmers(phone_number)
  WHERE phone_number IS NOT NULL;

-- ============================================================
-- Indexes
-- ============================================================

CREATE INDEX idx_agent_farmer_mappings_agent ON agent_farmer_mappings(agent_id);
CREATE INDEX idx_agent_farmer_mappings_farmer ON agent_farmer_mappings(farmer_id);
CREATE INDEX idx_agent_audit_log_agent ON agent_audit_log(agent_id);
CREATE INDEX idx_agent_audit_log_farmer ON agent_audit_log(farmer_id);
CREATE INDEX idx_agent_commissions_agent ON agent_commissions(agent_id);
CREATE INDEX idx_agent_commissions_farmer ON agent_commissions(farmer_id);
CREATE INDEX idx_agents_gmail ON agents(gmail_id);
CREATE INDEX idx_agents_cnic ON agents(cnic_number);
CREATE INDEX idx_agents_status ON agents(status);

-- ============================================================
-- Row Level Security
-- ============================================================

ALTER TABLE agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_farmer_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_commissions ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- RLS Policies
-- ============================================================

-- Agents: SELECT own record only
CREATE POLICY "agents_select_own" ON agents
  FOR SELECT USING (gmail_id = auth.jwt()->>'email');

-- Agent-Farmer Mappings: SELECT own mappings only
CREATE POLICY "agent_farmer_mappings_select_own" ON agent_farmer_mappings
  FOR SELECT USING (
    agent_id IN (
      SELECT id FROM agents WHERE gmail_id = auth.jwt()->>'email'
    )
  );

-- Agent Audit Log: SELECT own entries only
CREATE POLICY "agent_audit_log_select_own" ON agent_audit_log
  FOR SELECT USING (
    agent_id IN (
      SELECT id FROM agents WHERE gmail_id = auth.jwt()->>'email'
    )
  );

-- Agent Commissions: SELECT own records only
CREATE POLICY "agent_commissions_select_own" ON agent_commissions
  FOR SELECT USING (
    agent_id IN (
      SELECT id FROM agents WHERE gmail_id = auth.jwt()->>'email'
    )
  );
