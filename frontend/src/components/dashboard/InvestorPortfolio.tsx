"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useSupabase } from "@/components/providers/SupabaseProvider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  OfferingStatusBadge,
  TransactionLink,
  formatDate,
} from "@/components/dashboard/HarvestShared";
import { isDemoMode, DEMO_TOKEN_PURCHASES } from "@/lib/demo";
import { authFetch } from "@/lib/auth-fetch";
import type { TokenPurchase, HarvestOffering } from "@/lib/types";

interface InvestmentWithOffering extends TokenPurchase {
  offering?: HarvestOffering;
}

interface PortfolioSummary {
  totalInvested: number;
  activeInvestments: number;
  expectedReturns: number;
  realizedReturns: number;
}

/**
 * Investor portfolio view showing summary card and individual investment cards.
 * Subscribes to Realtime for status change notifications.
 */
export default function InvestorPortfolio() {
  const { supabase } = useSupabase();
  const [investments, setInvestments] = useState<InvestmentWithOffering[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchInvestments = useCallback(async () => {
    try {
      if (isDemoMode()) {
        setInvestments(DEMO_TOKEN_PURCHASES);
        setLoading(false);
        return;
      }

      const res = await authFetch("/api/harvest/my-investments");
      if (!res.ok) throw new Error("Failed to load investments");
      const data = await res.json();
      setInvestments(data.investments ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load investments");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInvestments();
  }, [fetchInvestments]);

  // Subscribe to Realtime for purchase and offering status changes
  useEffect(() => {
    if (!supabase || isDemoMode()) return;

    const channel = supabase
      .channel("investor-portfolio")
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "token_purchases",
        },
        () => {
          fetchInvestments();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "harvest_offerings",
        },
        () => {
          fetchInvestments();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, fetchInvestments]);

  const summary: PortfolioSummary = investments.reduce(
    (acc, inv) => {
      if (inv.status === "confirmed") {
        acc.totalInvested += inv.total_cost_usdc;
        if (
          inv.offering?.status &&
          ["open", "funded", "closed", "settling"].includes(inv.offering.status)
        ) {
          acc.activeInvestments += 1;
          // Estimated return = purchase cost (principal is not returned; return is from settlement distribution)
          acc.expectedReturns += inv.total_cost_usdc;
        }
        if (inv.offering?.status === "settled") {
          // Realized returns tracked via settlement distribution
          acc.realizedReturns += inv.total_cost_usdc;
        }
      }
      return acc;
    },
    { totalInvested: 0, activeInvestments: 0, expectedReturns: 0, realizedReturns: 0 },
  );

  if (loading) {
    return (
      <div className="space-y-4">
        <Card className="border-white/10 bg-white/5">
          <CardHeader>
            <Skeleton className="h-6 w-48" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-20 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-white/10 bg-white/5">
        <CardContent className="py-8 text-center">
          <p className="text-sm text-red-400">{error}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Portfolio summary */}
      <Card className="border-white/10 bg-white/5">
        <CardHeader>
          <CardTitle className="text-white">Portfolio Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <p className="text-xs text-gray-500">Total Invested</p>
              <p className="text-lg font-medium text-white">
                {summary.totalInvested.toFixed(2)} USDC
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Active Investments</p>
              <p className="text-lg font-medium text-white">
                {summary.activeInvestments}
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Expected Returns</p>
              <p className="text-lg font-medium text-emerald">
                {summary.expectedReturns.toFixed(2)} USDC
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Realized Returns</p>
              <p className="text-lg font-medium text-blue-400">
                {summary.realizedReturns.toFixed(2)} USDC
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Investment cards */}
      {investments.length === 0 ? (
        <Card className="border-white/10 bg-white/5">
          <CardContent className="py-8 text-center">
            <p className="text-sm text-gray-400">
              No investments yet. Browse the marketplace to find offerings.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {investments.map((inv) => (
            <InvestmentCard key={inv.id} investment={inv} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Investment Card ────────────────────────────────────────────────────────

function InvestmentCard({ investment }: { investment: InvestmentWithOffering }) {
  const offering = investment.offering;

  return (
    <motion.div
      initial={{ opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.15 }}
    >
      <Card className="border-white/10 bg-white/5">
        <CardContent className="py-4 space-y-3">
          {/* Top row */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-white capitalize">
                {offering?.crop_type ?? "Unknown"}
              </span>
              <span className="text-xs text-gray-500">
                {investment.token_quantity} tokens
              </span>
            </div>
            <div className="flex items-center gap-2">
              {investment.status === "refunded" && (
                <Badge
                  variant="outline"
                  className="bg-blue-500/20 text-blue-400 border-blue-500/30"
                >
                  Refunded
                </Badge>
              )}
              {offering && <OfferingStatusBadge status={offering.status} />}
            </div>
          </div>

          {/* Investment details */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <p className="text-xs text-gray-500">Purchase Price</p>
              <p className="text-sm font-medium text-white">
                {investment.total_cost_usdc.toFixed(4)} USDC
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Token Price</p>
              <p className="text-sm font-medium text-gray-300">
                {investment.token_price_usdc.toFixed(4)} USDC
              </p>
            </div>
            {offering && (
              <div>
                <p className="text-xs text-gray-500">Harvest Date</p>
                <p className="text-sm font-medium text-gray-300">
                  {formatDate(offering.expected_harvest_date)}
                </p>
              </div>
            )}
            <div>
              <p className="text-xs text-gray-500">Purchased</p>
              <p className="text-sm font-medium text-gray-300">
                {formatDate(investment.created_at)}
              </p>
            </div>
          </div>

          {/* Transaction links */}
          <div className="flex flex-wrap gap-3">
            {investment.tx_signature && (
              <TransactionLink
                txSignature={investment.tx_signature}
                label="Purchase tx"
              />
            )}
            {investment.refund_tx_signature && (
              <TransactionLink
                txSignature={investment.refund_tx_signature}
                label="Refund tx"
              />
            )}
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}
