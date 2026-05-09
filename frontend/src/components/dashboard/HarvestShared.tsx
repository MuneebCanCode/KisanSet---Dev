"use client";

import { Badge } from "@/components/ui/badge";
import type { OfferingStatus, SettlementStatus } from "@/lib/types";

// ─── Offering Status Badge ──────────────────────────────────────────────────

const STATUS_COLORS: Record<OfferingStatus, string> = {
  draft: "bg-amber-500/20 text-amber-400 border-amber-500/30",
  open: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  funded: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  closed: "bg-gray-500/20 text-gray-400 border-gray-500/30",
  settling: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  settled: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  expired: "bg-red-500/20 text-red-400 border-red-500/30",
  cancelled: "bg-gray-500/20 text-gray-400 border-gray-500/30",
};

const STATUS_LABELS: Record<OfferingStatus, string> = {
  draft: "Draft",
  open: "Open",
  funded: "Funded",
  closed: "Closed",
  settling: "Settling",
  settled: "Settled",
  expired: "Expired",
  cancelled: "Cancelled",
};

interface OfferingStatusBadgeProps {
  status: OfferingStatus;
  settlementStatus?: SettlementStatus | null;
  /** If true, shows 'Awaiting Expiry Processing' for past-window offerings */
  awaitingExpiry?: boolean;
}

/**
 * Color-coded badge for offering status.
 * Special cases:
 * - 'Under Review' when settling + review_required
 * - 'Awaiting Expiry Processing' for past-window offerings not yet expired by cron
 */
export function OfferingStatusBadge({
  status,
  settlementStatus,
  awaitingExpiry,
}: OfferingStatusBadgeProps) {
  if (awaitingExpiry) {
    return (
      <Badge
        variant="outline"
        className="bg-orange-500/20 text-orange-400 border-orange-500/30"
      >
        Awaiting Expiry Processing
      </Badge>
    );
  }

  if (status === "settling" && settlementStatus === "review_required") {
    return (
      <Badge
        variant="outline"
        className="bg-purple-500/20 text-purple-400 border-purple-500/30"
      >
        Under Review
      </Badge>
    );
  }

  return (
    <Badge variant="outline" className={STATUS_COLORS[status]}>
      {STATUS_LABELS[status]}
    </Badge>
  );
}

// ─── Funding Progress Bar ───────────────────────────────────────────────────

interface FundingProgressBarProps {
  tokensSold: number;
  totalTokenSupply: number;
}

/**
 * Visual progress bar showing tokens_sold / total_token_supply percentage.
 */
export function FundingProgressBar({
  tokensSold,
  totalTokenSupply,
}: FundingProgressBarProps) {
  const percentage =
    totalTokenSupply > 0
      ? Math.min(100, Math.round((tokensSold / totalTokenSupply) * 100))
      : 0;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-gray-400">Funding Progress</span>
        <span className="text-white font-medium">{percentage}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-emerald transition-all duration-300"
          style={{ width: `${percentage}%` }}
        />
      </div>
      <p className="text-xs text-gray-500">
        {tokensSold.toLocaleString()} / {totalTokenSupply.toLocaleString()}{" "}
        tokens sold
      </p>
    </div>
  );
}

// ─── Token Price Display ────────────────────────────────────────────────────

interface TokenPriceDisplayProps {
  priceUsdc: number;
  showDisclaimer?: boolean;
}

/**
 * Displays token price in USDC with optional disclaimer text.
 */
export function TokenPriceDisplay({
  priceUsdc,
  showDisclaimer = false,
}: TokenPriceDisplayProps) {
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium text-white">
        {priceUsdc.toFixed(4)} USDC
        <span className="ml-1 text-xs text-gray-500">per token</span>
      </p>
      {showDisclaimer && (
        <p className="text-xs text-gray-500 italic">
          Token price reflects estimated yield value. Actual returns may be
          higher or lower based on harvest results.
        </p>
      )}
    </div>
  );
}

// ─── Transaction Link ───────────────────────────────────────────────────────

interface TransactionLinkProps {
  txSignature: string;
  label?: string;
}

/**
 * Clickable Solana Explorer link for transaction signatures.
 */
export function TransactionLink({
  txSignature,
  label = "View on Solana Explorer",
}: TransactionLinkProps) {
  const network =
    typeof window !== "undefined"
      ? (process.env.NEXT_PUBLIC_SOLANA_NETWORK ?? "devnet")
      : "devnet";

  return (
    <a
      href={`https://explorer.solana.com/tx/${txSignature}?cluster=${network}`}
      target="_blank"
      rel="noopener noreferrer"
      className="text-xs text-solana-purple hover:underline"
    >
      {label} →
    </a>
  );
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/**
 * Check if an offering is past its settlement window but not yet expired by cron.
 */
export function isAwaitingExpiry(
  status: OfferingStatus,
  expectedHarvestDate: string,
): boolean {
  if (!["open", "funded", "closed"].includes(status)) return false;
  const harvestDate = new Date(expectedHarvestDate);
  const windowEnd = new Date(
    harvestDate.getTime() + 30 * 24 * 60 * 60 * 1000,
  );
  return new Date() > windowEnd;
}

export function formatDate(dateStr: string | null): string {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatTimeRemaining(harvestDateStr: string): string {
  const harvestDate = new Date(harvestDateStr);
  const now = new Date();
  const diffMs = harvestDate.getTime() - now.getTime();
  if (diffMs <= 0) return "Past harvest date";
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (days > 30) return `${days} days`;
  if (days > 0) return `${days} day${days === 1 ? "" : "s"}`;
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  return `${hours} hour${hours === 1 ? "" : "s"}`;
}
