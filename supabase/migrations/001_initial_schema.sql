-- KisanSet Initial Schema Migration
-- Includes: tables, indexes, RLS policies, pg_cron jobs

-- ============================================================
-- Extensions
-- ============================================================
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_cron";

-- ============================================================
-- Tables
-- ============================================================

-- Farmers table
CREATE TABLE farmers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gmail_id TEXT UNIQUE NOT NULL,
  full_name TEXT,
  phone_number TEXT,
  kast_wallet_address TEXT,
  land_plots JSONB DEFAULT '[]'::jsonb,
  profile_complete BOOLEAN GENERATED ALWAYS AS (
    kast_wallet_address IS NOT NULL
    AND jsonb_array_length(COALESCE(land_plots, '[]'::jsonb)) > 0
  ) STORED,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Verification sessions table
CREATE TABLE verification_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID NOT NULL REFERENCES farmers(id),
  session_token TEXT UNIQUE NOT NULL,
  desktop_gmail TEXT NOT NULL,
  mobile_gmail TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'mobile_connected', 'verifying', 'complete', 'cnft_failed', 'failed')),
  ai_result JSONB,
  geo_result JSONB,
  liveness_result JSONB,
  ipfs_hash TEXT,
  cnft_mint_address TEXT,
  error_details TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Loans table
CREATE TABLE loans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID NOT NULL REFERENCES farmers(id),
  verification_session_id UUID UNIQUE NOT NULL REFERENCES verification_sessions(id),
  amount_usdc NUMERIC(10,2) NOT NULL,
  solana_tx_signature TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'disbursed', 'tx_failed', 'repaid', 'defaulted')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  disbursed_at TIMESTAMPTZ,
  due_date TIMESTAMPTZ,
  error_details TEXT
);

-- ============================================================
-- Indexes
-- ============================================================
CREATE INDEX idx_farmers_gmail ON farmers(gmail_id);
CREATE INDEX idx_sessions_token ON verification_sessions(session_token);
CREATE INDEX idx_sessions_farmer ON verification_sessions(farmer_id);
CREATE INDEX idx_sessions_status ON verification_sessions(status);
CREATE INDEX idx_loans_farmer ON loans(farmer_id);
CREATE INDEX idx_loans_status ON loans(status);
CREATE INDEX idx_loans_due_date ON loans(due_date) WHERE status = 'disbursed';

-- ============================================================
-- Row Level Security
-- ============================================================
ALTER TABLE farmers ENABLE ROW LEVEL SECURITY;
ALTER TABLE verification_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE loans ENABLE ROW LEVEL SECURITY;

-- RLS Policies: SELECT only (all mutations via service role)
CREATE POLICY "farmers_select_own" ON farmers
  FOR SELECT USING (gmail_id = auth.jwt()->>'email');

CREATE POLICY "sessions_select_own" ON verification_sessions
  FOR SELECT USING (
    desktop_gmail = auth.jwt()->>'email'
    OR mobile_gmail = auth.jwt()->>'email'
  );

CREATE POLICY "loans_select_own" ON loans
  FOR SELECT USING (
    farmer_id IN (
      SELECT id FROM farmers WHERE gmail_id = auth.jwt()->>'email'
    )
  );

-- ============================================================
-- pg_cron Scheduled Jobs
-- ============================================================

-- Session expiry: every 60 seconds, mark expired sessions as failed
-- Includes: pending, mobile_connected, verifying, AND cnft_failed statuses
SELECT cron.schedule(
  'expire-sessions',
  '* * * * *',
  $$
    UPDATE verification_sessions
    SET status = 'failed', updated_at = NOW()
    WHERE status IN ('pending', 'mobile_connected', 'verifying', 'cnft_failed')
    AND expires_at < NOW();
  $$
);

-- Loan default: every 24 hours at midnight
-- 1. Mark overdue disbursed loans as defaulted
-- 2. Mark stale pending loans (>24h) as tx_failed
SELECT cron.schedule(
  'default-loans',
  '0 0 * * *',
  $$
    UPDATE loans SET status = 'defaulted', error_details = 'Loan past due date'
    WHERE status = 'disbursed' AND due_date < NOW();

    UPDATE loans SET status = 'tx_failed', error_details = 'Stale pending loan cleaned up'
    WHERE status = 'pending' AND created_at < NOW() - INTERVAL '24 hours';
  $$
);
