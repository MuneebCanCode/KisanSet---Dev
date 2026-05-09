-- Harvest Tokenization Schema Migration
-- Includes: tables, indexes, RLS policies, cron job comments

-- ============================================================
-- Tables
-- ============================================================

-- Harvest offerings table
CREATE TABLE harvest_offerings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID NOT NULL REFERENCES farmers(id),
  verification_session_id UUID NOT NULL REFERENCES verification_sessions(id),
  land_plot_index INTEGER NOT NULL,
  expected_yield_kg NUMERIC(10,2) NOT NULL,
  estimated_price_per_kg_usdc NUMERIC(10,4) NOT NULL,
  tokenization_percentage NUMERIC(5,2) NOT NULL CHECK (tokenization_percentage BETWEEN 1 AND 50),
  total_token_supply INTEGER NOT NULL CHECK (total_token_supply BETWEEN 10 AND 100000),
  tokens_sold INTEGER NOT NULL DEFAULT 0,
  token_price_usdc NUMERIC(12,4) NOT NULL,
  token_mint_address TEXT,
  escrow_pda_address TEXT,
  mint_tx_signature TEXT,
  crop_type TEXT NOT NULL,
  farmer_wallet_address TEXT NOT NULL,
  expected_harvest_date DATE NOT NULL,
  platform_fee_bps INTEGER NOT NULL DEFAULT 200 CHECK (platform_fee_bps BETWEEN 0 AND 1000),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'open', 'funded', 'closed', 'settling', 'settled', 'expired', 'cancelled')),
  offering_opens_at TIMESTAMPTZ,
  error_details TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Token purchases table
CREATE TABLE token_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offering_id UUID NOT NULL REFERENCES harvest_offerings(id),
  investor_id UUID NOT NULL REFERENCES farmers(id),
  token_quantity INTEGER NOT NULL CHECK (token_quantity > 0),
  total_cost_usdc NUMERIC(12,4) NOT NULL,
  token_price_usdc NUMERIC(12,4) NOT NULL,
  idempotency_key TEXT UNIQUE NOT NULL,
  purchase_expires_at TIMESTAMPTZ NOT NULL,
  tx_signature TEXT,
  refund_tx_signature TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'failed', 'refunded')),
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Harvest settlements table
CREATE TABLE harvest_settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offering_id UUID UNIQUE NOT NULL REFERENCES harvest_offerings(id),
  settlement_idempotency_key TEXT UNIQUE NOT NULL,
  actual_yield_sold_kg NUMERIC(10,2) NOT NULL,
  actual_price_per_kg_usdc NUMERIC(10,4) NOT NULL,
  total_revenue_usdc NUMERIC(12,4) NOT NULL,
  farmer_deposit_usdc NUMERIC(12,4) NOT NULL,
  investor_share_usdc NUMERIC(12,4) NOT NULL,
  platform_fee_usdc NUMERIC(12,4) NOT NULL,
  distributable_amount_usdc NUMERIC(12,4) NOT NULL,
  total_tokens_purchased INTEGER NOT NULL,
  total_batches INTEGER NOT NULL DEFAULT 1,
  completed_batches INTEGER NOT NULL DEFAULT 0,
  batch_tx_signatures JSONB DEFAULT '[]'::jsonb,
  settlement_details JSONB,
  deposit_tx_signature TEXT,
  status TEXT NOT NULL DEFAULT 'pending_deposit'
    CHECK (status IN ('pending_deposit', 'pending_review', 'pending', 'completed', 'partial_failure', 'review_required', 'rejected')),
  proof_of_sale TEXT,
  operator_resolution TEXT CHECK (operator_resolution IN ('approve', 'reject')),
  operator_adjusted_revenue_usdc NUMERIC(12,4),
  resolved_at TIMESTAMPTZ,
  review_details JSONB,
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Harvest transaction log table
CREATE TABLE harvest_tx_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offering_id UUID NOT NULL REFERENCES harvest_offerings(id),
  tx_type TEXT NOT NULL
    CHECK (tx_type IN ('mint', 'purchase', 'deposit_settlement', 'settle_batch', 'refund_batch', 'close_offering', 'close_for_purchases', 'status_change')),
  tx_signature TEXT,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'confirmed', 'failed')),
  submitted_at TIMESTAMPTZ DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ,
  error_details TEXT,
  CONSTRAINT tx_signature_required CHECK (tx_type = 'status_change' OR tx_signature IS NOT NULL)
);

-- ============================================================
-- Indexes
-- ============================================================

-- harvest_offerings indexes
CREATE INDEX idx_harvest_offerings_farmer ON harvest_offerings(farmer_id);
CREATE INDEX idx_harvest_offerings_status ON harvest_offerings(status);
CREATE INDEX idx_harvest_offerings_harvest_date ON harvest_offerings(expected_harvest_date);
CREATE INDEX idx_harvest_offerings_marketplace ON harvest_offerings(status, created_at DESC);
CREATE UNIQUE INDEX idx_harvest_offerings_active_verification
  ON harvest_offerings(verification_session_id)
  WHERE status NOT IN ('cancelled', 'expired', 'settled');

-- token_purchases indexes
CREATE INDEX idx_token_purchases_offering ON token_purchases(offering_id);
CREATE INDEX idx_token_purchases_investor ON token_purchases(investor_id);
CREATE INDEX idx_token_purchases_offering_status ON token_purchases(offering_id, status);
CREATE INDEX idx_token_purchases_pending_expiry ON token_purchases(purchase_expires_at)
  WHERE status = 'pending';
CREATE INDEX idx_token_purchases_investor_pending ON token_purchases(investor_id)
  WHERE status = 'pending';

-- harvest_settlements indexes (offering_id already UNIQUE)
CREATE INDEX idx_harvest_settlements_status ON harvest_settlements(status);

-- harvest_tx_log indexes
CREATE INDEX idx_harvest_tx_log_offering ON harvest_tx_log(offering_id);
CREATE INDEX idx_harvest_tx_log_type ON harvest_tx_log(tx_type);

-- ============================================================
-- Row Level Security
-- ============================================================
ALTER TABLE harvest_offerings ENABLE ROW LEVEL SECURITY;
ALTER TABLE token_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE harvest_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE harvest_tx_log ENABLE ROW LEVEL SECURITY;

-- Offerings: public marketplace visibility for open/funded/closed/settling/settled/expired
-- Draft and cancelled visible only to owning farmer
CREATE POLICY "harvest_offerings_select_public" ON harvest_offerings
  FOR SELECT USING (
    status IN ('open', 'funded', 'closed', 'settling', 'settled', 'expired')
    OR farmer_id IN (
      SELECT id FROM farmers WHERE gmail_id = auth.jwt()->>'email'
    )
  );

-- Purchases: investors see only their own purchases
CREATE POLICY "token_purchases_select_own" ON token_purchases
  FOR SELECT USING (
    investor_id IN (
      SELECT id FROM farmers WHERE gmail_id = auth.jwt()->>'email'
    )
  );

-- Settlements: visible to anyone who can see the offering
CREATE POLICY "harvest_settlements_select" ON harvest_settlements
  FOR SELECT USING (
    offering_id IN (
      SELECT id FROM harvest_offerings
      WHERE status IN ('open', 'funded', 'closed', 'settling', 'settled', 'expired')
      OR farmer_id IN (
        SELECT id FROM farmers WHERE gmail_id = auth.jwt()->>'email'
      )
    )
  );

-- Tx log: visible to anyone who can see the offering
CREATE POLICY "harvest_tx_log_select" ON harvest_tx_log
  FOR SELECT USING (
    offering_id IN (
      SELECT id FROM harvest_offerings
      WHERE status IN ('open', 'funded', 'closed', 'settling', 'settled', 'expired')
      OR farmer_id IN (
        SELECT id FROM farmers WHERE gmail_id = auth.jwt()->>'email'
      )
    )
  );

-- ============================================================
-- pg_cron Scheduled Jobs for Harvest Tokenization
-- ============================================================

-- Cleanup expired purchases: every 2 minutes
-- (Handled by POST /api/harvest/cleanup-expired-purchases cron webhook)

-- Expire offerings: daily at 2 AM
-- (Handled by POST /api/harvest/expire-offerings cron webhook)

-- Reconcile escrow balances: every hour
-- (Handled by POST /api/harvest/reconcile cron webhook)
