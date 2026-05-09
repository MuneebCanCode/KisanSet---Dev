// Re-export all types from the shared package for backward compatibility
export type {
  LandPlot,
  Farmer,
  VerificationSessionStatus,
  VerificationSession,
  LoanStatus,
  Loan,
  AiResult,
  GeoResult,
  LivenessResult,
  ProofBundle,
  PolicyStatus,
  CoverageType,
  InsurancePolicy,
  WeatherSnapshot,
  WeatherRegion,
  OfferingStatus,
  PurchaseStatus,
  SettlementStatus,
  HarvestOffering,
  TokenPurchase,
  HarvestSettlement,
  HarvestTxLog,
} from "@kisanset/shared/types";

// ─── Agent Types ────────────────────────────────────────────────────────────

export type AgentStatus = 'pending_approval' | 'approved' | 'suspended' | 'rejected';
export type AgentType = 'shop_owner' | 'field_officer' | 'arhti' | 'educated_villager' | 'other';
export type AuditActionType = 'verification' | 'loan_disbursement' | 'insurance_purchase' | 'harvest_offering' | 'settlement' | 'farmer_onboarding' | 'mapping_change';
export type CommissionOperationType = 'verification' | 'loan_disbursement' | 'insurance_purchase' | 'harvest_offering' | 'settlement';
export type CommissionStatus = 'pending' | 'paid' | 'cancelled';

export interface Agent {
  id: string;
  gmail_id: string;
  full_name: string;
  phone_number: string;
  cnic_number: string;
  location_area: string;
  agent_type: AgentType;
  status: AgentStatus;
  created_at: string;
  updated_at: string;
}

export interface AgentFarmerMapping {
  id: string;
  agent_id: string;
  farmer_id: string;
  consent_given: boolean;
  consent_timestamp: string | null;
  status: 'active' | 'inactive';
  created_at: string;
  updated_at: string;
}

export interface AuditLogEntry {
  id: string;
  agent_id: string;
  farmer_id: string;
  action_type: AuditActionType;
  reference_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface CommissionRecord {
  id: string;
  agent_id: string;
  farmer_id: string;
  operation_type: CommissionOperationType;
  reference_id: string;
  amount_usdc: number;
  status: CommissionStatus;
  created_at: string;
  paid_at: string | null;
  // Joined fields (optional, populated by API)
  farmer_name?: string;
}

export interface CommissionSummary {
  total_earned: number;
  total_pending: number;
  total_paid: number;
  count_by_operation_type: Record<CommissionOperationType, number>;
}

export interface CommissionRateConfig {
  id: string;
  operation_type: CommissionOperationType;
  rate_usdc: number;
  updated_at: string;
  updated_by: string | null;
}

export interface FarmerWithStats extends Farmer {
  verification_count: number;
  mapping_status: 'active' | 'inactive';
}
