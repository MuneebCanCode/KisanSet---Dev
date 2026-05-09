"use client";

import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import {
  COVERAGE_PERIOD_OPTIONS,
  INSURANCE_MIN_PAYOUT_USDC,
  INSURANCE_MAX_PAYOUT_USDC,
} from "@/lib/constants";
import type { CoverageType } from "@/lib/types";

export interface InsuranceConfig {
  coverageType: CoverageType;
  coverageDays: number;
  payoutAmountUsdc: number;
}

interface InsuranceConfigOptionsProps {
  value: InsuranceConfig;
  onChange: (config: InsuranceConfig) => void;
}

const COVERAGE_TYPES: { value: CoverageType; label: string; desc: string }[] = [
  { value: "drought", label: "Drought", desc: "Low rainfall protection" },
  { value: "flood", label: "Flood", desc: "Excess rainfall protection" },
  { value: "both", label: "Both", desc: "Full weather coverage" },
];

/**
 * Insurance coverage configuration: type, period, and payout amount.
 * Emits onChange on every interaction for real-time premium recalculation.
 */
export default function InsuranceConfigOptions({
  value,
  onChange,
}: InsuranceConfigOptionsProps) {
  return (
    <div className="space-y-5">
      {/* Coverage Type */}
      <div className="space-y-2">
        <label className="text-sm font-medium text-gray-300">
          Coverage Type
        </label>
        <div className="grid grid-cols-3 gap-2">
          {COVERAGE_TYPES.map((ct) => (
            <Button
              key={ct.value}
              variant={value.coverageType === ct.value ? "default" : "outline"}
              size="sm"
              onClick={() =>
                onChange({ ...value, coverageType: ct.value })
              }
              className={
                value.coverageType === ct.value
                  ? "bg-emerald/20 text-emerald border-emerald/40 hover:bg-emerald/30"
                  : "border-white/10 text-gray-400 hover:text-white hover:border-white/20"
              }
            >
              <span className="flex flex-col items-center gap-0.5">
                <span className="text-xs font-medium">{ct.label}</span>
              </span>
            </Button>
          ))}
        </div>
      </div>

      {/* Coverage Period */}
      <div className="space-y-2">
        <label className="text-sm font-medium text-gray-300">
          Coverage Period
        </label>
        <div className="flex gap-2">
          {COVERAGE_PERIOD_OPTIONS.map((days) => (
            <Button
              key={days}
              variant={value.coverageDays === days ? "default" : "outline"}
              size="sm"
              onClick={() => onChange({ ...value, coverageDays: days })}
              className={
                value.coverageDays === days
                  ? "bg-emerald/20 text-emerald border-emerald/40 hover:bg-emerald/30"
                  : "border-white/10 text-gray-400 hover:text-white hover:border-white/20"
              }
            >
              {days} days
            </Button>
          ))}
        </div>
      </div>

      {/* Payout Amount */}
      <div className="space-y-2">
        <label className="text-sm font-medium text-gray-300">
          Payout Amount
        </label>
        <div className="text-center">
          <span className="text-3xl font-bold text-emerald">
            {value.payoutAmountUsdc}
          </span>
          <span className="ml-2 text-sm text-gray-400">USDC</span>
        </div>
        <div className="px-2">
          <Slider
            min={INSURANCE_MIN_PAYOUT_USDC}
            max={INSURANCE_MAX_PAYOUT_USDC}
            value={[value.payoutAmountUsdc]}
            onValueChange={(v) => {
              const vals = Array.isArray(v) ? v : [v];
              onChange({ ...value, payoutAmountUsdc: vals[0] });
            }}
          />
          <div className="mt-1 flex justify-between text-xs text-gray-500">
            <span>{INSURANCE_MIN_PAYOUT_USDC} USDC</span>
            <span>{INSURANCE_MAX_PAYOUT_USDC} USDC</span>
          </div>
        </div>
      </div>
    </div>
  );
}
