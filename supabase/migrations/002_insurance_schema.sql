-- KisanSet Insurance Extension Migration
-- Adds: insurance_policies, weather_snapshots tables with indexes, RLS, constraints

-- ============================================================
-- Weather Snapshots Table (created first for FK reference)
-- ============================================================

CREATE TABLE weather_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id TEXT NOT NULL,
  metric_type TEXT NOT NULL CHECK (metric_type IN ('rainfall', 'temperature')),
  value NUMERIC(10,4) NOT NULL,
  confidence NUMERIC(10,4) NOT NULL,
  observation_timestamp TIMESTAMPTZ NOT NULL,
  region_lat NUMERIC(10,6) NOT NULL,
  region_lng NUMERIC(10,6) NOT NULL,
  status TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'stale', 'unavailable')),
  source TEXT NOT NULL DEFAULT 'openweathermap',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- Insurance Policies Table
-- ============================================================

CREATE TABLE insurance_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID NOT NULL REFERENCES farmers(id),
  loan_id UUID REFERENCES loans(id),
  land_plot_index INTEGER NOT NULL,
  coverage_type TEXT NOT NULL CHECK (coverage_type IN ('drought', 'flood', 'both')),
  coverage_days INTEGER NOT NULL CHECK (coverage_days IN (30, 60, 90)),
  payout_amount_usdc NUMERIC(10,2) NOT NULL,
  premium_amount_usdc NUMERIC(10,2) NOT NULL,
  drought_threshold_mm NUMERIC(8,2),
  flood_threshold_mm NUMERIC(8,2),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'triggered', 'paid_out', 'payout_failed', 'expired', 'cancelled')),
  trigger_snapshot_id UUID REFERENCES weather_snapshots(id),
  trigger_details JSONB,
  payout_tx_signature TEXT,
  weather_region_id TEXT,
  error_details TEXT,
  idempotency_key TEXT UNIQUE,
  retry_count INTEGER NOT NULL DEFAULT 0,
  activated_at TIMESTAMPTZ,
  triggered_at TIMESTAMPTZ,
  paid_out_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Partial unique constraint: prevent duplicate insurance on same loan
CREATE UNIQUE INDEX idx_insurance_unique_loan
  ON insurance_policies(loan_id)
  WHERE status IN ('pending', 'active');

-- ============================================================
-- Indexes
-- ============================================================

CREATE INDEX idx_insurance_farmer ON insurance_policies(farmer_id);
CREATE INDEX idx_insurance_loan ON insurance_policies(loan_id);
CREATE INDEX idx_insurance_status ON insurance_policies(status);
CREATE INDEX idx_insurance_expires_active ON insurance_policies(expires_at)
  WHERE status = 'active';
CREATE INDEX idx_insurance_region ON insurance_policies(weather_region_id)
  WHERE status IN ('pending', 'active');
CREATE INDEX idx_insurance_payout_failed ON insurance_policies(status, retry_count)
  WHERE status = 'payout_failed';

CREATE INDEX idx_weather_region ON weather_snapshots(region_id);
CREATE INDEX idx_weather_timestamp ON weather_snapshots(observation_timestamp);
CREATE INDEX idx_weather_region_timestamp ON weather_snapshots(region_id, observation_timestamp DESC);

-- ============================================================
-- Row Level Security
-- ============================================================

ALTER TABLE insurance_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE weather_snapshots ENABLE ROW LEVEL SECURITY;

-- Farmers can view only their own policies (matches loans table RLS pattern)
CREATE POLICY "insurance_select_own" ON insurance_policies
  FOR SELECT USING (
    farmer_id IN (
      SELECT id FROM farmers WHERE gmail_id = auth.jwt()->>'email'
    )
  );

-- Weather data is public — any authenticated user can read
CREATE POLICY "weather_select_all" ON weather_snapshots
  FOR SELECT USING (auth.role() = 'authenticated');
