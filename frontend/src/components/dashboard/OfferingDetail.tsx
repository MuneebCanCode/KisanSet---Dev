"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useSupabase } from "@/components/providers/SupabaseProvider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import TokenPurchaseForm from "@/components/dashboard/TokenPurchaseForm";
import {
  OfferingStatusBadge,
  FundingProgressBar,
  TransactionLink,
  TokenPriceDisplay,
  isAwaitingExpiry,
  formatDate,
} from "@/components/dashboard/HarvestShared";
import { isDemoMode, DEMO_HARVEST_OFFERINGS } from "@/lib/demo";
import { authFetch } from "@/lib/auth-fetch";
import type { HarvestOffering, HarvestSettlement } from "@/lib/types";

interface OfferingDetailProps {
  offeringId: string;
  onBack?: () => void;
}

interface OfferingDetailData {
  offering: HarvestOffering;
  purchase_summary?: { total_purchased: number; investor_count: number };
  escrow_balance?: number;
  settlement?: HarvestSettlement | null;
  recent_purchases?: Array<{
    investor_id_short: string;
    token_quantity: number;
    created_at: string;
  }>;
}

/**
 * Full offering detail view with purchase form, funding progress,
 * recent purchases, escrow balance, and Supabase Realtime subscription.
 */
export default function OfferingDetail({
  offeringId,
  onBack,
}: OfferingDetailProps) {
  const { supabase } = useSupabase();
  const [data, setData] = useState<OfferingDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOffering = useCallback(async () => {
    try {
      if (isDemoMode()) {
        const demoOffering = DEMO_HARVEST_OFFERINGS.find((o) => o.id === offeringId);
        if (demoOffering) {
          setData({
            offering: demoOffering,
            purchase_summary: {
              total_purchased: demoOffering.tokens_sold,
              investor_count: Math.max(1, Math.floor(demoOffering.tokens_sold / 100)),
            },
            escrow_balance: demoOffering.tokens_sold * demoOffering.token_price_usdc,
            settlement: null,
          });
        }
        setLoading(false);
        return;
      }

      const res = await authFetch(`/api/harvest/offerings/${offeringId}`);
      if (!res.ok) {
        throw new Error(res.status === 404 ? "Offering not found" : "Failed to load offering");
      }
      const json = await res.json();
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load offering");
    } finally {
      setLoading(false);
    }
  }, [offeringId]);

  useEffect(() => {
    fetchOffering();
  }, [fetchOffering]);

  // Subscribe to Supabase Realtime for live updates
  useEffect(() => {
    if (!supabase || isDemoMode()) return;

    const channel = supabase
      .channel(`offering-${offeringId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "harvest_offerings",
          filter: `id=eq.${offeringId}`,
        },
        () => {
          fetchOffering();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "token_purchases",
          filter: `offering_id=eq.${offeringId}`,
        },
        () => {
          fetchOffering();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, offeringId, fetchOffering]);

  if (loading) {
    return (
      <Card className="border-white/10 bg-white/5">
        <CardHeader>
          <Skeleton className="h-6 w-48" />
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-4 w-64" />
          <Skeleton className="h-20 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (error || !data) {
    return (
      <Card className="border-white/10 bg-white/5">
        <CardContent className="py-8 text-center space-y-3">
          <p className="text-sm text-red-400">{error ?? "Offering not found"}</p>
          {onBack && (
            <Button variant="outline" size="sm" onClick={onBack} className="border-white/10 text-gray-300">
              ← Back to Marketplace
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  const { offering, purchase_summary, escrow_balance, settlement, recent_purchases } = data;
  const awaitingExpiry = isAwaitingExpiry(offering.status, offering.expected_harvest_date);
  const canPurchase =
    (offering.status === "open" || offering.status === "funded") && !awaitingExpiry;

  return (
    <div className="space-y-4">
      {/* Back button */}
      {onBack && (
        <Button variant="ghost" size="sm" onClick={onBack} className="text-gray-400 hover:text-white">
          ← Back to Marketplace
        </Button>
      )}

      {/* Offering header */}
      <Card className="border-white/10 bg-white/5">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-white capitalize">
              {offering.crop_type} Harvest Offering
            </CardTitle>
            <OfferingStatusBadge
              status={offering.status}
              settlementStatus={settlement?.status}
              awaitingExpiry={awaitingExpiry}
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Awaiting expiry message */}
          {awaitingExpiry && (
            <div className="rounded-lg border border-orange-500/30 bg-orange-500/10 p-3">
              <p className="text-sm text-orange-400">
                This offering is past its settlement window and is awaiting expiry processing.
                Purchases are no longer accepted.
              </p>
            </div>
          )}

          {/* Under review message */}
          {offering.status === "settling" && settlement?.status === "review_required" && (
            <div className="rounded-lg border border-purple-500/30 bg-purple-500/10 p-3">
              <p className="text-sm text-purple-400">
                This offering&apos;s harvest report is currently under operator review.
                Settlement is paused pending review completion.
              </p>
            </div>
          )}

          {/* Offering parameters */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-gray-500">Token Price</p>
              <TokenPriceDisplay priceUsdc={offering.token_price_usdc} />
            </div>
            <div>
              <p className="text-xs text-gray-500">Expected Yield</p>
              <p className="text-sm font-medium text-white">
                {offering.expected_yield_kg.toLocaleString()} kg
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Est. Price/kg</p>
              <p className="text-sm font-medium text-white">
                {offering.estimated_price_per_kg_usdc.toFixed(2)} USDC
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Tokenization</p>
              <p className="text-sm font-medium text-white">
                {offering.tokenization_percentage}%
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Harvest Date</p>
              <p className="text-sm font-medium text-white">
                {formatDate(offering.expected_harvest_date)}
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Platform Fee</p>
              <p className="text-sm font-medium text-white">
                {(offering.platform_fee_bps / 100).toFixed(1)}%
              </p>
            </div>
          </div>

          {/* Funding progress */}
          <FundingProgressBar
            tokensSold={offering.tokens_sold}
            totalTokenSupply={offering.total_token_supply}
          />

          {/* Escrow balance + purchase summary */}
          <div className="grid grid-cols-2 gap-4">
            {escrow_balance != null && (
              <div>
                <p className="text-xs text-gray-500">On-Chain Escrow</p>
                <p className="text-sm font-medium text-white">
                  {escrow_balance.toFixed(2)} USDC
                </p>
              </div>
            )}
            {purchase_summary && (
              <>
                <div>
                  <p className="text-xs text-gray-500">Investors</p>
                  <p className="text-sm font-medium text-white">
                    {purchase_summary.investor_count}
                  </p>
                </div>
              </>
            )}
          </div>

          {/* Mint tx link */}
          {offering.mint_tx_signature && (
            <TransactionLink
              txSignature={offering.mint_tx_signature}
              label="View mint transaction"
            />
          )}
        </CardContent>
      </Card>

      {/* Recent purchases */}
      {recent_purchases && recent_purchases.length > 0 && (
        <Card className="border-white/10 bg-white/5">
          <CardHeader>
            <CardTitle className="text-white text-sm">Recent Purchases</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {recent_purchases.map((purchase, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between text-sm border-b border-white/5 pb-2 last:border-0"
                >
                  <span className="text-gray-400">
                    Investor …{purchase.investor_id_short}
                  </span>
                  <span className="text-white">
                    {purchase.token_quantity} tokens
                  </span>
                  <span className="text-xs text-gray-500">
                    {formatDate(purchase.created_at)}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Purchase form */}
      {canPurchase && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          <TokenPurchaseForm
            offering={offering}
            onPurchaseComplete={fetchOffering}
          />
        </motion.div>
      )}
    </div>
  );
}
