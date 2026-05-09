"use client";

import { useCallback, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import InsuranceConfigOptions, {
  type InsuranceConfig,
} from "@/components/dashboard/InsuranceConfigOptions";
import PremiumPreviewDisplay, {
  type PremiumResult,
} from "@/components/dashboard/PremiumPreviewDisplay";
import { LOAN_MIN_USDC } from "@/lib/constants";

export interface LoanInsuranceState {
  enabled: boolean;
  config: InsuranceConfig;
  premium: PremiumResult | null;
}

interface LoanInsuranceToggleProps {
  loanAmountUsdc: number;
  landPlotIndex: number;
  onChange: (state: LoanInsuranceState) => void;
}

/**
 * "Add Weather Insurance" toggle for the loan request form.
 * Shows config + premium as a line item, validates net >= 10 USDC.
 */
export default function LoanInsuranceToggle({
  loanAmountUsdc,
  landPlotIndex,
  onChange,
}: LoanInsuranceToggleProps) {
  const [enabled, setEnabled] = useState(false);
  const [config, setConfig] = useState<InsuranceConfig>({
    coverageType: "drought",
    coverageDays: 30,
    payoutAmountUsdc: 100,
  });
  const [premium, setPremium] = useState<PremiumResult | null>(null);

  const netAmount = premium
    ? loanAmountUsdc - premium.premium_amount_usdc
    : loanAmountUsdc;
  const netTooLow = enabled && premium != null && netAmount < LOAN_MIN_USDC;

  const handleToggle = useCallback(() => {
    const next = !enabled;
    setEnabled(next);
    onChange({
      enabled: next,
      config,
      premium: next ? premium : null,
    });
  }, [enabled, config, premium, onChange]);

  const handleConfigChange = useCallback(
    (newConfig: InsuranceConfig) => {
      setConfig(newConfig);
      onChange({ enabled, config: newConfig, premium });
    },
    [enabled, premium, onChange]
  );

  const handlePremiumChange = useCallback(
    (result: PremiumResult | null) => {
      setPremium(result);
      onChange({ enabled, config, premium: result });
    },
    [enabled, config, onChange]
  );

  return (
    <div className="space-y-3">
      {/* Toggle */}
      <button
        type="button"
        onClick={handleToggle}
        className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/5 px-4 py-3 transition-colors hover:bg-white/10"
      >
        <div className="flex items-center gap-3">
          <span className="text-lg">🛡️</span>
          <div className="text-left">
            <p className="text-sm font-medium text-white">
              Add Weather Insurance
            </p>
            <p className="text-xs text-gray-400">
              Protect against drought or flood
            </p>
          </div>
        </div>
        <div
          className={`h-5 w-9 rounded-full transition-colors ${
            enabled ? "bg-emerald" : "bg-gray-600"
          }`}
        >
          <div
            className={`h-4 w-4 translate-y-0.5 rounded-full bg-white transition-transform ${
              enabled ? "translate-x-4.5" : "translate-x-0.5"
            }`}
          />
        </div>
      </button>

      {/* Expanded config */}
      <AnimatePresence>
        {enabled && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="space-y-4 rounded-lg border border-white/10 bg-white/5 p-4">
              <InsuranceConfigOptions
                value={config}
                onChange={handleConfigChange}
              />

              <PremiumPreviewDisplay
                config={config}
                landPlotIndex={landPlotIndex}
                onPremiumChange={handlePremiumChange}
              />

              {/* Loan Summary */}
              {premium && (
                <div className="space-y-2 border-t border-white/10 pt-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-400">Gross Loan</span>
                    <span className="text-white">
                      {loanAmountUsdc.toFixed(2)} USDC
                    </span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-400">Insurance Premium</span>
                    <span className="text-amber-400">
                      −{premium.premium_amount_usdc.toFixed(2)} USDC
                    </span>
                  </div>
                  <div className="flex justify-between text-sm font-medium border-t border-white/10 pt-2">
                    <span className="text-gray-300">Net Amount</span>
                    <span
                      className={netTooLow ? "text-red-400" : "text-emerald"}
                    >
                      {netAmount.toFixed(2)} USDC
                    </span>
                  </div>
                  {netTooLow && (
                    <p className="text-xs text-red-400">
                      Net loan amount must be at least {LOAN_MIN_USDC} USDC.
                      Increase loan amount or reduce payout.
                    </p>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
