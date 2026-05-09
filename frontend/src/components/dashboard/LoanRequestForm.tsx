"use client";

import { useCallback, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import LoanPollingIndicator from "@/components/dashboard/LoanPollingIndicator";
import LoanInsuranceToggle, {
  type LoanInsuranceState,
} from "@/components/dashboard/LoanInsuranceToggle";
import { authFetch } from "@/lib/auth-fetch";
import { LOAN_MIN_USDC, LOAN_MAX_USDC } from "@/lib/constants";

interface LoanRequestFormProps {
  farmerId: string;
  verificationSessionId: string;
  onLoanCreated?: () => void;
}

/**
 * Loan request form with a slider for selecting loan amount (10–500 USDC).
 *
 * On confirm, POSTs to /api/loan/request. On 202 response, passes the
 * loanId to LoanPollingIndicator to track disbursement status.
 *
 * When insurance is enabled via the toggle, calls POST /api/insurance/purchase/loan
 * instead of the standard loan request.
 */
export default function LoanRequestForm({
  farmerId,
  verificationSessionId,
  onLoanCreated,
}: LoanRequestFormProps) {
  const [amount, setAmount] = useState<number>(LOAN_MIN_USDC);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loanId, setLoanId] = useState<string | null>(null);
  const [insurance, setInsurance] = useState<LoanInsuranceState>({
    enabled: false,
    config: { coverageType: "drought", coverageDays: 30, payoutAmountUsdc: 100 },
    premium: null,
  });

  const handleInsuranceChange = useCallback(
    (state: LoanInsuranceState) => setInsurance(state),
    []
  );

  const netAmount = insurance.enabled && insurance.premium
    ? amount - insurance.premium.premium_amount_usdc
    : amount;
  const netTooLow = insurance.enabled && insurance.premium != null && netAmount < LOAN_MIN_USDC;

  async function handleConfirm() {
    setSubmitting(true);
    setError(null);

    try {
      // Insurance-linked loan flow
      if (insurance.enabled && insurance.premium) {
        const res = await authFetch("/api/insurance/purchase/loan", {
          method: "POST",
          body: JSON.stringify({
            loan_id: null, // Will be created server-side
            land_plot_index: 0,
            coverage_type: insurance.config.coverageType,
            coverage_days: insurance.config.coverageDays,
            payout_amount_usdc: insurance.config.payoutAmountUsdc,
            premium_amount_usdc: insurance.premium.premium_amount_usdc,
            farmer_id: farmerId,
            verification_session_id: verificationSessionId,
            amount_usdc: amount,
          }),
        });

        if (res.status === 202) {
          const data = await res.json();
          setLoanId(data.loanId);
          onLoanCreated?.();
        } else {
          const body = await res.json().catch(() => ({}));
          setError(body.error ?? `Request failed (${res.status})`);
        }
        return;
      }

      // Standard loan flow
      const res = await authFetch("/api/loan/request", {
        method: "POST",
        body: JSON.stringify({
          farmerId,
          verificationSessionId,
          amountUsdc: amount,
        }),
      });

      if (res.status === 202) {
        const data = await res.json();
        setLoanId(data.loanId);
        onLoanCreated?.();
      } else {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? `Request failed (${res.status})`);
      }
    } catch {
      setError("An unexpected error occurred. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  // If a loan has been created, show the polling indicator
  if (loanId) {
    return (
      <LoanPollingIndicator
        loanId={loanId}
        onComplete={() => {
          onLoanCreated?.();
        }}
      />
    );
  }

  return (
    <Card className="border-white/10 bg-white/5">
      <CardHeader>
        <CardTitle className="text-white">Request Micro-Loan</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-sm text-gray-400">
          Your crop verification is complete. Select a loan amount to receive
          USDC directly to your KAST Wallet.
        </p>

        {/* Amount display */}
        <div className="text-center">
          <span className="text-4xl font-bold text-emerald">{amount}</span>
          <span className="ml-2 text-lg text-gray-400">USDC</span>
        </div>

        {/* Slider */}
        <div className="px-2">
          <Slider
            min={LOAN_MIN_USDC}
            max={LOAN_MAX_USDC}
            value={[amount]}
            onValueChange={(value) => {
              const values = Array.isArray(value) ? value : [value];
              setAmount(values[0]);
            }}
          />
          <div className="mt-2 flex justify-between text-xs text-gray-500">
            <span>{LOAN_MIN_USDC} USDC</span>
            <span>{LOAN_MAX_USDC} USDC</span>
          </div>
        </div>

        {/* Insurance Toggle */}
        <LoanInsuranceToggle
          loanAmountUsdc={amount}
          landPlotIndex={0}
          onChange={handleInsuranceChange}
        />

        {error && (
          <p className="text-sm text-red-400" role="alert">
            {error}
          </p>
        )}

        {/* Confirm button */}
        <Button
          onClick={handleConfirm}
          disabled={submitting || netTooLow}
          className="w-full bg-emerald text-white hover:bg-emerald-dark disabled:opacity-50"
          size="lg"
        >
          {submitting ? (
            <span className="flex items-center gap-2">
              <svg
                className="h-4 w-4 animate-spin"
                viewBox="0 0 24 24"
                fill="none"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                />
              </svg>
              Submitting…
            </span>
          ) : insurance.enabled && insurance.premium ? (
            `Confirm Loan + Insurance — ${netAmount.toFixed(2)} USDC net`
          ) : (
            `Confirm Loan — ${amount} USDC`
          )}
        </Button>
      </CardContent>
    </Card>
  );
}
