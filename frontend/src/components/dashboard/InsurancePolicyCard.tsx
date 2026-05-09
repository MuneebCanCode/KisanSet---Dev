"use client";

import { motion } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import {
  CoverageTypeBadge,
  PolicyStatusBadge,
} from "@/components/dashboard/InsuranceShared";
import type { InsurancePolicy } from "@/lib/types";

interface InsurancePolicyCardProps {
  policy: InsurancePolicy;
  onClick?: (policy: InsurancePolicy) => void;
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Summary card for a single insurance policy.
 * Shows coverage type, period, payout, premium, and status.
 */
export default function InsurancePolicyCard({
  policy,
  onClick,
}: InsurancePolicyCardProps) {
  return (
    <motion.div
      whileHover={{ scale: 1.01 }}
      whileTap={{ scale: 0.99 }}
      transition={{ duration: 0.15 }}
    >
      <Card
        className="border-white/10 bg-white/5 cursor-pointer transition-colors hover:bg-white/8"
        onClick={() => onClick?.(policy)}
      >
        <CardContent className="py-4 space-y-3">
          {/* Top row: badges */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CoverageTypeBadge type={policy.coverage_type} />
              <span className="text-xs text-gray-500">
                {policy.coverage_days} days
              </span>
            </div>
            <PolicyStatusBadge status={policy.status} />
          </div>

          {/* Amounts */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-gray-500">Payout</p>
              <p className="text-sm font-medium text-white">
                {policy.payout_amount_usdc} USDC
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Premium</p>
              <p className="text-sm font-medium text-gray-300">
                {policy.premium_amount_usdc} USDC
              </p>
            </div>
          </div>

          {/* Dates */}
          <div className="flex items-center justify-between text-xs text-gray-500">
            <span>Created {formatDate(policy.created_at)}</span>
            {policy.expires_at && (
              <span>Expires {formatDate(policy.expires_at)}</span>
            )}
          </div>

          {/* Loan linked indicator */}
          {policy.loan_id && (
            <div className="text-xs text-solana-purple">
              Linked to loan
            </div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}
