import { z } from "zod";

/**
 * Validates a Solana public key (base58, 32–44 chars).
 */
export const solanaPublicKeySchema = z
  .string()
  .min(32, "Wallet address is too short")
  .max(44, "Wallet address is too long")
  .regex(/^[1-9A-HJ-NP-Za-km-z]+$/, "Invalid Solana wallet address");

// ─── Verify Routes ──────────────────────────────────────────────────────────

/** POST /api/verify/initiate — no body needed */
export const verifyInitiateSchema = z.object({});

/** POST /api/verify/connect */
export const verifyConnectSchema = z.object({
  sessionToken: z.string().min(1, "sessionToken is required"),
});

/** POST /api/verify/start */
export const verifyStartSchema = z.object({
  sessionId: z.string().uuid("sessionId must be a valid UUID"),
});

/** POST /api/verify/complete */
export const verifyCompleteSchema = z.object({
  sessionId: z.string().uuid("sessionId must be a valid UUID"),
  imageBlob: z.string().min(1, "imageBlob is required"),
  aiResult: z.object({}).passthrough(),
  geoResult: z.object({}).passthrough(),
  livenessResult: z.object({}).passthrough(),
});

/** POST /api/verify/failed */
export const verifyFailedSchema = z.object({
  sessionId: z.string().uuid("sessionId must be a valid UUID"),
  failedChecks: z.array(z.string()).min(1, "failedChecks must contain at least one entry"),
  checkResults: z.object({}).passthrough(),
});

/** POST /api/verify/cnft-retry */
export const cnftRetrySchema = z.object({
  sessionId: z.string().uuid("sessionId must be a valid UUID"),
});

// ─── Loan Routes ────────────────────────────────────────────────────────────

/** POST /api/loan/request */
export const loanRequestSchema = z.object({
  farmerId: z.string().uuid("farmerId must be a valid UUID"),
  verificationSessionId: z.string().uuid("verificationSessionId must be a valid UUID"),
  amountUsdc: z.number().min(10, "Minimum loan amount is 10 USDC").max(500, "Maximum loan amount is 500 USDC"),
});

/** POST /api/loan/repaid */
export const loanRepaidSchema = z.object({
  loanId: z.string().uuid("loanId must be a valid UUID"),
  loanAccountAddress: solanaPublicKeySchema,
});

/**
 * POST /api/loan/retry/[loanId] — no body needed (loanId from URL param).
 * Exported for documentation completeness; not used in route validation.
 */
export const loanRetrySchema = z.object({});

// ─── Profile Route ──────────────────────────────────────────────────────────

const landPlotSchema = z.object({
  id: z.string().min(1),
  center_lat: z
    .number()
    .min(-90, "Latitude must be between -90 and 90")
    .max(90, "Latitude must be between -90 and 90"),
  center_lng: z
    .number()
    .min(-180, "Longitude must be between -180 and 180")
    .max(180, "Longitude must be between -180 and 180"),
  radius_m: z.number().positive("Radius must be a positive number"),
  crop_type: z.string().min(1, "Crop type is required"),
});

// ─── Insurance Routes ────────────────────────────────────────────────────────

/** POST /api/insurance/calculate-premium */
export const calculatePremiumSchema = z.object({
  coverage_type: z.enum(["drought", "flood", "both"]),
  coverage_days: z.number().refine((v) => [30, 60, 90].includes(v), {
    message: "coverage_days must be 30, 60, or 90",
  }),
  payout_amount_usdc: z.number().min(10, "Minimum payout is 10 USDC").max(500, "Maximum payout is 500 USDC"),
  land_plot_index: z.number().int().min(0, "land_plot_index must be a non-negative integer"),
});

/** POST /api/insurance/purchase/loan */
export const purchaseLoanInsuranceSchema = z.object({
  loan_id: z.string().uuid("loan_id must be a valid UUID"),
  land_plot_index: z.number().int().min(0, "land_plot_index must be a non-negative integer"),
  coverage_type: z.enum(["drought", "flood", "both"]),
  coverage_days: z.number().refine((v) => [30, 60, 90].includes(v), {
    message: "coverage_days must be 30, 60, or 90",
  }),
  payout_amount_usdc: z.number().min(10, "Minimum payout is 10 USDC").max(500, "Maximum payout is 500 USDC"),
  premium_amount_usdc: z.number().min(0.5, "Minimum premium is 0.50 USDC").max(50, "Maximum premium is 50 USDC"),
  idempotency_key: z.string().uuid().optional(),
});

/** POST /api/insurance/purchase/standalone */
export const purchaseStandaloneInsuranceSchema = z.object({
  land_plot_index: z.number().int().min(0, "land_plot_index must be a non-negative integer"),
  coverage_type: z.enum(["drought", "flood", "both"]),
  coverage_days: z.number().refine((v) => [30, 60, 90].includes(v), {
    message: "coverage_days must be 30, 60, or 90",
  }),
  payout_amount_usdc: z.number().min(10, "Minimum payout is 10 USDC").max(500, "Maximum payout is 500 USDC"),
  premium_amount_usdc: z.number().min(0.5, "Minimum premium is 0.50 USDC").max(50, "Maximum premium is 50 USDC"),
  idempotency_key: z.string().uuid("idempotency_key must be a valid UUID"),
});

/** POST /api/insurance/activate */
export const activateInsuranceSchema = z.object({
  policy_id: z.string().uuid("policy_id must be a valid UUID"),
  solana_tx_signature: z.string().min(1, "solana_tx_signature is required"),
});

// ─── Profile Route ──────────────────────────────────────────────────────────

/** POST /api/profile */
export const profileSchema = z.object({
  full_name: z.string().min(1, "Full name is required"),
  phone_number: z.string().min(1, "Phone number is required"),
  kast_wallet_address: solanaPublicKeySchema,
  land_plots: z
    .array(landPlotSchema)
    .min(1, "At least one land plot is required"),
});

// ─── Harvest Routes ────────────────────────────────────────────────────────

/** POST /api/harvest/create */
export const createOfferingSchema = z.object({
  land_plot_index: z.number().int().min(0),
  expected_yield_kg: z.number().min(10).max(100_000),
  estimated_price_per_kg_usdc: z.number().min(0.01).max(100.0),
  tokenization_percentage: z.number().min(1).max(50),
  total_token_supply: z.number().int().min(10).max(100_000),
  expected_harvest_date: z.string().refine(
    (d) => {
      const date = new Date(d);
      if (isNaN(date.getTime())) return false;
      const now = new Date();
      const minDate = new Date(now.getTime() + 30 * 86_400_000);
      const maxDate = new Date(now.getTime() + 365 * 86_400_000);
      return date >= minDate && date <= maxDate;
    },
    { message: "Expected harvest date must be between 30 and 365 days from today" },
  ),
  platform_fee_bps: z.number().int().min(0).max(1000).optional().default(200),
});

/** POST /api/harvest/purchase */
export const purchaseTokensSchema = z.object({
  offering_id: z.string().uuid(),
  token_quantity: z.number().int().min(1),
  idempotency_key: z.string().uuid(),
  investor_wallet_address: solanaPublicKeySchema,
});

/** POST /api/harvest/purchase/confirm */
export const confirmPurchaseSchema = z.object({
  purchase_id: z.string().uuid(),
  tx_signature: z.string().min(1),
  idempotency_key: z.string().uuid(),
});

/** POST /api/harvest/settle */
export const settleOfferingSchema = z.object({
  offering_id: z.string().uuid(),
  actual_yield_sold_kg: z.number().min(0),
  actual_price_per_kg_usdc: z.number().min(0),
  proof_of_sale: z.string().optional(),
});

/** POST /api/harvest/settle/confirm-deposit */
export const confirmDepositSchema = z.object({
  settlement_id: z.string().uuid(),
  deposit_tx_signature: z.string().min(1),
});

/** POST /api/harvest/settle/retry-deposit */
export const retryDepositSchema = z.object({
  settlement_id: z.string().uuid(),
});

/** POST /api/harvest/settle/resolve */
export const resolveSettlementSchema = z.object({
  settlement_id: z.string().uuid(),
  resolution: z.enum(["approve", "reject"]),
  adjusted_revenue_usdc: z.number().min(0).optional(),
});

/** GET /api/harvest/offerings query params */
export const listOfferingsQuerySchema = z.object({
  status: z.string().optional(),
  crop_type: z.string().optional(),
  min_price: z.coerce.number().min(0).optional(),
  max_price: z.coerce.number().min(0).optional(),
  sort_by: z
    .enum(["created_at", "token_price_usdc", "funding_progress", "expected_harvest_date"])
    .optional(),
  sort_order: z.enum(["asc", "desc"]).optional().default("desc"),
  page: z.coerce.number().int().min(1).optional().default(1),
  page_size: z.coerce.number().int().min(1).max(100).optional().default(20),
});

// ─── Agent Routes ──────────────────────────────────────────────────────────

/** POST /api/agent/register */
export const agentRegistrationSchema = z.object({
  full_name: z.string().min(1, "Full name is required"),
  phone_number: z.string().regex(/^03\d{9}$/, "Must be a valid Pakistani mobile number (03XXXXXXXXX)"),
  cnic_number: z.string().regex(/^\d{13}$/, "CNIC must be exactly 13 digits"),
  location_area: z.string().min(1, "Location/area is required"),
  agent_type: z.enum(["shop_owner", "field_officer", "arhti", "educated_villager", "other"]),
});

/** POST /api/agent/farmers/onboard */
export const agentOnboardFarmerSchema = z.object({
  full_name: z.string().min(1, "Full name is required"),
  phone_number: z.string().regex(/^03\d{9}$/, "Must be a valid Pakistani mobile number (03XXXXXXXXX)"),
  cnic_number: z.string().regex(/^\d{13}$/, "CNIC must be exactly 13 digits").optional(),
  land_plots: z.array(z.object({
    id: z.string().min(1),
    center_lat: z.number().min(-90).max(90),
    center_lng: z.number().min(-180).max(180),
    radius_m: z.number().positive(),
    crop_type: z.string().min(1),
  })).min(1, "At least one land plot is required"),
});

/** POST /api/agent/farmers/:farmerId/loan/request */
export const agentProxyLoanSchema = z.object({
  verificationSessionId: z.string().uuid(),
  amountUsdc: z.number().min(10).max(500),
});

/** POST /api/agent/farmers/:farmerId/insurance/purchase */
export const agentProxyInsuranceSchema = z.object({
  loanId: z.string().uuid().optional(),
  landPlotIndex: z.number().int().min(0),
  coverageType: z.enum(["drought", "flood", "both"]),
  coverageDays: z.number().refine((v) => [30, 60, 90].includes(v)),
  payoutAmountUsdc: z.number().min(10).max(500),
  premiumAmountUsdc: z.number().min(0.5).max(50),
  idempotencyKey: z.string().uuid(),
});

/** POST /api/agent/farmers/:farmerId/harvest/create */
export const agentProxyHarvestSchema = z.object({
  landPlotIndex: z.number().int().min(0),
  expectedYieldKg: z.number().min(10).max(100_000),
  estimatedPricePerKgUsdc: z.number().min(0.01).max(100),
  tokenizationPercentage: z.number().min(1).max(50),
  totalTokenSupply: z.number().int().min(10).max(100_000),
  expectedHarvestDate: z.string(),
  platformFeeBps: z.number().int().min(0).max(1000).optional().default(200),
});

/** POST /api/agent/farmers/:farmerId/harvest/settle */
export const agentProxySettlementSchema = z.object({
  offeringId: z.string().uuid(),
  actualYieldSoldKg: z.number().min(0),
  actualPricePerKgUsdc: z.number().min(0),
  proofOfSale: z.string().optional(),
});

/** PUT /api/admin/commission-rates */
export const updateCommissionRateSchema = z.object({
  operation_type: z.enum(["verification", "loan_disbursement", "insurance_purchase", "harvest_offering", "settlement"]),
  rate_usdc: z.number().min(0).max(100),
});

/** GET /api/agent/farmers query params */
export const agentFarmerListQuerySchema = z.object({
  search: z.string().optional(),
  profile_complete: z.coerce.boolean().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  page_size: z.coerce.number().int().min(1).max(100).optional().default(20),
});

/** GET /api/agent/commissions query params */
export const commissionHistoryQuerySchema = z.object({
  operation_type: z.enum(["verification", "loan_disbursement", "insurance_purchase", "harvest_offering", "settlement"]).optional(),
  date_from: z.string().optional(),
  date_to: z.string().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  page_size: z.coerce.number().int().min(1).max(100).optional().default(20),
});
