"use client";

import { motion } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import {
  OfferingStatusBadge,
  FundingProgressBar,
  isAwaitingExpiry,
  formatDate,
  formatTimeRemaining,
} from "@/components/dashboard/HarvestShared";
import type { HarvestOffering } from "@/lib/types";

interface OfferingCardProps {
  offering: HarvestOffering;
  /** Optional farmer name to display (first name only for privacy) */
  farmerName?: string;
  onClick?: (offering: HarvestOffering) => void;
}

/**
 * Summary card for a single harvest offering in the marketplace.
 * Shows farmer name, crop type, yield, harvest date, token price,
 * tokens sold, funding progress, and time remaining.
 */
export default function OfferingCard({
  offering,
  farmerName,
  onClick,
}: OfferingCardProps) {
  const awaitingExpiry = isAwaitingExpiry(
    offering.status,
    offering.expected_harvest_date,
  );

  return (
    <motion.div
      whileHover={{ scale: 1.01 }}
      whileTap={{ scale: 0.99 }}
      transition={{ duration: 0.15 }}
    >
      <Card
        className="border-white/10 bg-white/5 cursor-pointer transition-colors hover:bg-white/8"
        onClick={() => onClick?.(offering)}
      >
        <CardContent className="py-4 space-y-3">
          {/* Top row: crop type + status */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-white capitalize">
                {offering.crop_type}
              </span>
              {farmerName && (
                <span className="text-xs text-gray-500">
                  by {farmerName}
                </span>
              )}
            </div>
            <OfferingStatusBadge
              status={offering.status}
              awaitingExpiry={awaitingExpiry}
            />
          </div>

          {/* Key metrics */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <p className="text-xs text-gray-500">Token Price</p>
              <p className="text-sm font-medium text-white">
                {offering.token_price_usdc.toFixed(4)} USDC
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Expected Yield</p>
              <p className="text-sm font-medium text-gray-300">
                {offering.expected_yield_kg.toLocaleString()} kg
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Time Remaining</p>
              <p className="text-sm font-medium text-gray-300">
                {formatTimeRemaining(offering.expected_harvest_date)}
              </p>
            </div>
          </div>

          {/* Funding progress */}
          <FundingProgressBar
            tokensSold={offering.tokens_sold}
            totalTokenSupply={offering.total_token_supply}
          />

          {/* Bottom row: harvest date */}
          <div className="flex items-center justify-between text-xs text-gray-500">
            <span>Harvest: {formatDate(offering.expected_harvest_date)}</span>
            <span>
              {offering.total_token_supply - offering.tokens_sold} tokens
              available
            </span>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}
