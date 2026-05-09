"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useSupabase } from "@/components/providers/SupabaseProvider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import SettlementForm from "@/components/dashboard/SettlementForm";
import {
  OfferingStatusBadge,
  FundingProgressBar,
  TransactionLink,
  formatDate,
  isAwaitingExpiry,
} from "@/components/dashboard/HarvestShared";
import { isDemoMode } from "@/lib/demo";
import { authFetch } from "@/lib/auth-fetch";
import type { HarvestOffering, HarvestSettlement } from "@/lib/types";

interface OfferingManageDetailProps {
  offeringId: string;
  onBack?: () => void;
}

interface OfferingManageData {
  offering: HarvestOffering;
  purchase_summary?: { total_purchased: number; investor_count: number };
  escrow_balance?: number;
  settlement?: HarvestSettlement | null;
}

/**
 * Farmer offering management view with funding progress, investor count,
 * escrow balance, cancel/close buttons, settlement form, and realtime updates.
 */
export default function OfferingManageDetail({
  offeringId,
  onBack,
}: OfferingManageDetailProps) {
  const { supabase } = useSupabase();
  const [data, setData] = useState<OfferingManageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [closeDialogOpen, setCloseDialogOpen] = useState(false);

  const fetchOffering = useCallback(async () => {
    try {
      if (isDemoMode()) {
        setLoading(false);
        return;
      }

      const res = await authFetch(`/api/harvest/offerings/${offeringId}`);
      if (!res.ok) throw new Error("Failed to load offering");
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

  // Realtime subscription for purchase and offering updates
  useEffect(() => {
    if (!supabase || isDemoMode()) return;

    const channel = supabase
      .channel(`manage-offering-${offeringId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "harvest_offerings",
          filter: `id=eq.${offeringId}`,
        },
        () => fetchOffering(),
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "token_purchases",
          filter: `offering_id=eq.${offeringId}`,
        },
        () => fetchOffering(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "harvest_settlements",
          filter: `offering_id=eq.${offeringId}`,
        },
        () => fetchOffering(),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, offeringId, fetchOffering]);

  // Cancel offering
  const handleCancel = useCallback(async () => {
    setActionLoading(true);
    setError(null);
    try {
      if (isDemoMode()) {
        await new Promise((r) => setTimeout(r, 2000));
        setCancelDialogOpen(false);
        fetchOffering();
        return;
      }

      const res = await authFetch(`/api/harvest/offerings/${offeringId}/cancel`, {
        method: "POST",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Cancel failed");
      }
      setCancelDialogOpen(false);
      fetchOffering();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancel failed");
    } finally {
      setActionLoading(false);
    }
  }, [offeringId, fetchOffering]);

  // Close offering for purchases
  const handleClose = useCallback(async () => {
    setActionLoading(true);
    setError(null);
    try {
      if (isDemoMode()) {
        await new Promise((r) => setTimeout(r, 2000));
        setCloseDialogOpen(false);
        fetchOffering();
        return;
      }

      const res = await authFetch(
        `/api/harvest/offerings/${offeringId}/close`,
        { method: "POST" },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Close failed");
      }
      setCloseDialogOpen(false);
      fetchOffering();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Close failed");
    } finally {
      setActionLoading(false);
    }
  }, [offeringId, fetchOffering]);

  if (loading) {
    return (
      <Card className="border-white/10 bg-white/5">
        <CardHeader>
          <Skeleton className="h-6 w-48" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-20 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (error && !data) {
    return (
      <Card className="border-white/10 bg-white/5">
        <CardContent className="py-8 text-center space-y-3">
          <p className="text-sm text-red-400">{error}</p>
          {onBack && (
            <Button variant="outline" size="sm" onClick={onBack} className="border-white/10 text-gray-300">
              ← Back
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  if (!data) return null;

  const { offering, purchase_summary, escrow_balance, settlement } = data;
  const hasConfirmedPurchases = (purchase_summary?.total_purchased ?? 0) > 0;
  const canCancel = offering.status === "open" && !hasConfirmedPurchases;
  const canClose = offering.status === "open" || offering.status === "funded";

  // Settlement window check
  const now = new Date();
  const harvestDate = new Date(offering.expected_harvest_date);
  const windowEnd = new Date(harvestDate.getTime() + 30 * 24 * 60 * 60 * 1000);
  const inSettlementWindow =
    (offering.status === "funded" || offering.status === "closed") &&
    now >= harvestDate &&
    now <= windowEnd;

  const showSettlementForm =
    inSettlementWindow ||
    settlement?.status === "pending_deposit" ||
    settlement?.status === "review_required";

  const isUnderReview =
    offering.status === "settling" && settlement?.status === "review_required";

  return (
    <div className="space-y-4">
      {/* Back button */}
      {onBack && (
        <Button variant="ghost" size="sm" onClick={onBack} className="text-gray-400 hover:text-white">
          ← Back to My Offerings
        </Button>
      )}

      {/* Offering header */}
      <Card className="border-white/10 bg-white/5">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-white capitalize">
              {offering.crop_type} — Manage Offering
            </CardTitle>
            <OfferingStatusBadge
              status={offering.status}
              settlementStatus={settlement?.status}
              awaitingExpiry={isAwaitingExpiry(offering.status, offering.expected_harvest_date)}
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Under review message */}
          {isUnderReview && (
            <div className="rounded-lg border border-purple-500/30 bg-purple-500/10 p-3">
              <p className="text-sm text-purple-400">
                Your harvest report is under review. You will be notified once an
                operator approves your submission. No deposit is required at this time.
              </p>
            </div>
          )}

          {/* Offering parameters */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-gray-500">Token Price</p>
              <p className="text-sm font-medium text-white">
                {offering.token_price_usdc.toFixed(4)} USDC
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Expected Yield</p>
              <p className="text-sm font-medium text-white">
                {offering.expected_yield_kg.toLocaleString()} kg
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Harvest Date</p>
              <p className="text-sm font-medium text-white">
                {formatDate(offering.expected_harvest_date)}
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Tokenization</p>
              <p className="text-sm font-medium text-white">
                {offering.tokenization_percentage}%
              </p>
            </div>
            {purchase_summary && (
              <div>
                <p className="text-xs text-gray-500">Investors</p>
                <p className="text-sm font-medium text-white">
                  {purchase_summary.investor_count}
                </p>
              </div>
            )}
            {escrow_balance != null && (
              <div>
                <p className="text-xs text-gray-500">Escrow Balance</p>
                <p className="text-sm font-medium text-white">
                  {escrow_balance.toFixed(2)} USDC
                </p>
              </div>
            )}
          </div>

          {/* Funding progress */}
          <FundingProgressBar
            tokensSold={offering.tokens_sold}
            totalTokenSupply={offering.total_token_supply}
          />

          {/* USDC raised */}
          {purchase_summary && (
            <div className="text-sm text-gray-400">
              Total raised:{" "}
              <span className="text-white font-medium">
                {(purchase_summary.total_purchased * offering.token_price_usdc).toFixed(2)}{" "}
                USDC
              </span>
            </div>
          )}

          {/* Mint tx */}
          {offering.mint_tx_signature && (
            <TransactionLink
              txSignature={offering.mint_tx_signature}
              label="View mint transaction"
            />
          )}

          {/* Error */}
          {error && (
            <p className="text-sm text-red-400" role="alert">
              {error}
            </p>
          )}

          {/* Action buttons */}
          <div className="flex flex-wrap gap-2">
            {/* Cancel button */}
            {canCancel && (
              <Dialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
                <DialogTrigger
                  render={
                    <Button
                      variant="destructive"
                      size="sm"
                    />
                  }
                >
                  Cancel Offering
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Cancel Offering</DialogTitle>
                    <DialogDescription>
                      This action is irreversible. The offering will be cancelled
                      and all on-chain accounts will be closed. Are you sure?
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button
                      variant="outline"
                      onClick={() => setCancelDialogOpen(false)}
                      disabled={actionLoading}
                    >
                      Keep Offering
                    </Button>
                    <Button
                      variant="destructive"
                      onClick={handleCancel}
                      disabled={actionLoading}
                    >
                      {actionLoading ? "Cancelling…" : "Yes, Cancel"}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}

            {/* Close for purchases button */}
            {canClose && (
              <Dialog open={closeDialogOpen} onOpenChange={setCloseDialogOpen}>
                <DialogTrigger
                  render={
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-white/10 text-gray-300"
                    />
                  }
                >
                  Close for Purchases
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Close Offering for Purchases</DialogTitle>
                    <DialogDescription>
                      This will stop accepting new token purchases. Existing
                      investors will keep their tokens. You can still settle the
                      offering after harvest.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button
                      variant="outline"
                      onClick={() => setCloseDialogOpen(false)}
                      disabled={actionLoading}
                    >
                      Keep Open
                    </Button>
                    <Button
                      onClick={handleClose}
                      disabled={actionLoading}
                      className="bg-emerald text-white hover:bg-emerald-dark"
                    >
                      {actionLoading ? "Closing…" : "Close Offering"}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Settlement section */}
      {showSettlementForm && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          <SettlementForm
            offering={offering}
            existingSettlement={settlement}
            onSettlementComplete={fetchOffering}
          />
        </motion.div>
      )}

      {/* Settlement status tracker */}
      {settlement &&
        settlement.status !== "review_required" &&
        settlement.status !== "pending_deposit" && (
          <Card className="border-white/10 bg-white/5">
            <CardHeader>
              <CardTitle className="text-white text-sm">
                Settlement Progress
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs text-gray-500">Status</p>
                  <p className="text-sm font-medium text-white capitalize">
                    {settlement.status.replace(/_/g, " ")}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Batches</p>
                  <p className="text-sm font-medium text-white">
                    {settlement.completed_batches} / {settlement.total_batches}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Farmer Deposit</p>
                  <p className="text-sm font-medium text-white">
                    {settlement.farmer_deposit_usdc.toFixed(4)} USDC
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Platform Fee</p>
                  <p className="text-sm font-medium text-white">
                    {settlement.platform_fee_usdc.toFixed(4)} USDC
                  </p>
                </div>
              </div>
              {settlement.deposit_tx_signature && (
                <TransactionLink
                  txSignature={settlement.deposit_tx_signature}
                  label="Deposit transaction"
                />
              )}
              {settlement.batch_tx_signatures.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs text-gray-500">Distribution Batches</p>
                  {settlement.batch_tx_signatures.map((sig, i) => (
                    <TransactionLink
                      key={sig}
                      txSignature={sig}
                      label={`Batch ${i + 1}`}
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
    </div>
  );
}
