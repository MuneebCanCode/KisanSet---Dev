export interface LandPlot {
  id: string;
  center_lat: number;
  center_lng: number;
  radius_m: number;
  crop_type: string;
}

export interface Farmer {
  id: string;
  gmail_id: string;
  full_name: string | null;
  phone_number: string | null;
  kast_wallet_address: string | null;
  land_plots: LandPlot[];
  profile_complete: boolean;
  created_at: string;
  updated_at: string;
}

export type VerificationSessionStatus =
  | 'pending'
  | 'mobile_connected'
  | 'verifying'
  | 'complete'
  | 'cnft_failed'
  | 'failed';

export interface VerificationSession {
  id: string;
  farmer_id: string;
  session_token: string;
  desktop_gmail: string;
  mobile_gmail: string | null;
  status: VerificationSessionStatus;
  ai_result: AiResult | null;
  geo_result: GeoResult | null;
  liveness_result: LivenessResult | null;
  ipfs_hash: string | null;
  cnft_mint_address: string | null;
  error_details: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export type LoanStatus =
  | 'pending'
  | 'disbursed'
  | 'tx_failed'
  | 'repaid'
  | 'defaulted';

export interface Loan {
  id: string;
  farmer_id: string;
  verification_session_id: string;
  amount_usdc: number;
  solana_tx_signature: string | null;
  status: LoanStatus;
  created_at: string;
  disbursed_at: string | null;
  due_date: string | null;
  error_details: string | null;
}

export interface AiResult {
  crop_type: string;
  health_score: number;
  yield_estimate: number;
  confidence: number;
}

export interface GeoResult {
  status: 'pass' | 'fail' | 'unavailable';
  device_lat: number;
  device_lng: number;
  matched_plot_id?: string;
}

export interface LivenessResult {
  status: 'pass' | 'fail';
  is_live: boolean;
  confidence: number;
}

export interface ProofBundle {
  version: '1.0';
  sessionId: string;
  farmerId: string;
  timestamp: string;
  image: string;
  aiResult: AiResult;
  geoResult: GeoResult;
  livenessResult: LivenessResult;
}

// ─── Insurance Types ────────────────────────────────────────────────────────

export type PolicyStatus =
  | 'pending'
  | 'active'
  | 'triggered'
  | 'paid_out'
  | 'payout_failed'
  | 'expired'
  | 'cancelled';

export type CoverageType = 'drought' | 'flood' | 'both';

export interface InsurancePolicy {
  id: string;
  farmer_id: string;
  loan_id: string | null;
  land_plot_index: number;
  coverage_type: CoverageType;
  coverage_days: number;
  payout_amount_usdc: number;
  premium_amount_usdc: number;
  drought_threshold_mm: number | null;
  flood_threshold_mm: number | null;
  status: PolicyStatus;
  trigger_snapshot_id: string | null;
  trigger_details: Record<string, unknown> | null;
  payout_tx_signature: string | null;
  weather_region_id: string | null;
  error_details: string | null;
  idempotency_key: string | null;
  retry_count: number;
  activated_at: string | null;
  triggered_at: string | null;
  paid_out_at: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WeatherSnapshot {
  id: string;
  region_id: string;
  metric_type: 'rainfall' | 'temperature';
  value: number;
  confidence: number;
  observation_timestamp: string;
  region_lat: number;
  region_lng: number;
  status: 'valid' | 'stale' | 'unavailable';
  source: string;
  created_at: string;
}

export interface WeatherRegion {
  region_id: string;
  display_name: string;
  bounding_box: {
    north: number;
    south: number;
    east: number;
    west: number;
  };
  representative_coords: {
    lat: number;
    lng: number;
  };
}

// ─── Harvest Tokenization Types ─────────────────────────────────────────────

export type OfferingStatus =
  | 'draft'
  | 'open'
  | 'funded'
  | 'closed'
  | 'settling'
  | 'settled'
  | 'expired'
  | 'cancelled';

export type PurchaseStatus = 'pending' | 'confirmed' | 'failed' | 'refunded';

export type SettlementStatus =
  | 'pending_deposit'
  | 'pending_review'
  | 'pending'
  | 'completed'
  | 'partial_failure'
  | 'review_required'
  | 'rejected';

export interface HarvestOffering {
  id: string;
  farmer_id: string;
  verification_session_id: string;
  land_plot_index: number;
  expected_yield_kg: number;
  estimated_price_per_kg_usdc: number;
  tokenization_percentage: number;
  total_token_supply: number;
  tokens_sold: number;
  token_price_usdc: number;
  token_mint_address: string | null;
  escrow_pda_address: string | null;
  mint_tx_signature: string | null;
  crop_type: string;
  farmer_wallet_address: string;
  expected_harvest_date: string;
  platform_fee_bps: number;
  status: OfferingStatus;
  offering_opens_at: string | null;
  error_details: string | null;
  created_at: string;
  updated_at: string;
}

export interface TokenPurchase {
  id: string;
  offering_id: string;
  investor_id: string;
  token_quantity: number;
  total_cost_usdc: number;
  token_price_usdc: number;
  idempotency_key: string;
  purchase_expires_at: string;
  tx_signature: string | null;
  refund_tx_signature: string | null;
  status: PurchaseStatus;
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface HarvestSettlement {
  id: string;
  offering_id: string;
  settlement_idempotency_key: string;
  actual_yield_sold_kg: number;
  actual_price_per_kg_usdc: number;
  total_revenue_usdc: number;
  farmer_deposit_usdc: number;
  investor_share_usdc: number;
  platform_fee_usdc: number;
  distributable_amount_usdc: number;
  total_tokens_purchased: number;
  total_batches: number;
  completed_batches: number;
  batch_tx_signatures: string[];
  settlement_details: Record<string, unknown> | null;
  deposit_tx_signature: string | null;
  status: SettlementStatus;
  proof_of_sale: string | null;
  operator_resolution: 'approve' | 'reject' | null;
  operator_adjusted_revenue_usdc: number | null;
  resolved_at: string | null;
  review_details: Record<string, unknown> | null;
  settled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface HarvestTxLog {
  id: string;
  offering_id: string;
  tx_type:
    | 'mint'
    | 'purchase'
    | 'deposit_settlement'
    | 'settle_batch'
    | 'refund_batch'
    | 'close_offering'
    | 'close_for_purchases'
    | 'status_change';
  tx_signature: string | null;
  status: 'submitted' | 'confirmed' | 'failed';
  submitted_at: string;
  confirmed_at: string | null;
  error_details: string | null;
}
