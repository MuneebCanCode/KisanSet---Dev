"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { CoverageType, PolicyStatus, WeatherSnapshot } from "@/lib/types";

// ─── Coverage Type Badge ────────────────────────────────────────────────────

const COVERAGE_COLORS: Record<CoverageType, string> = {
  drought: "bg-amber-500/20 text-amber-400 border-amber-500/30",
  flood: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  both: "bg-purple-500/20 text-purple-400 border-purple-500/30",
};

const COVERAGE_LABELS: Record<CoverageType, string> = {
  drought: "Drought",
  flood: "Flood",
  both: "Drought + Flood",
};

export function CoverageTypeBadge({ type }: { type: CoverageType }) {
  return (
    <Badge variant="outline" className={COVERAGE_COLORS[type]}>
      {COVERAGE_LABELS[type]}
    </Badge>
  );
}

// ─── Policy Status Badge ────────────────────────────────────────────────────

const STATUS_COLORS: Record<PolicyStatus, string> = {
  active: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  triggered: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  paid_out: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  expired: "bg-gray-500/20 text-gray-400 border-gray-500/30",
  pending: "bg-amber-500/20 text-amber-400 border-amber-500/30",
  payout_failed: "bg-red-500/20 text-red-400 border-red-500/30",
  cancelled: "bg-gray-500/20 text-gray-400 border-gray-500/30",
};

const STATUS_LABELS: Record<PolicyStatus, string> = {
  active: "Active",
  triggered: "Triggered",
  paid_out: "Paid Out",
  expired: "Expired",
  pending: "Pending",
  payout_failed: "Payout Failed",
  cancelled: "Cancelled",
};

export function PolicyStatusBadge({ status }: { status: PolicyStatus }) {
  return (
    <Badge variant="outline" className={STATUS_COLORS[status]}>
      {STATUS_LABELS[status]}
    </Badge>
  );
}

// ─── Payout Notification Banner ─────────────────────────────────────────────

interface PayoutNotificationBannerProps {
  status: PolicyStatus;
  payoutAmount?: number;
  txSignature?: string | null;
  onDismiss?: () => void;
}

export function PayoutNotificationBanner({
  status,
  payoutAmount,
  txSignature,
  onDismiss,
}: PayoutNotificationBannerProps) {
  if (status !== "triggered" && status !== "paid_out") return null;

  const isTriggered = status === "triggered";
  const network =
    typeof window !== "undefined"
      ? (process.env.NEXT_PUBLIC_SOLANA_NETWORK ?? "devnet")
      : "devnet";

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        className={`rounded-lg border p-4 ${
          isTriggered
            ? "border-yellow-500/30 bg-yellow-500/10"
            : "border-emerald-500/30 bg-emerald-500/10"
        }`}
      >
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <p
              className={`text-sm font-medium ${
                isTriggered ? "text-yellow-400" : "text-emerald-400"
              }`}
            >
              {isTriggered
                ? "⚡ Weather trigger condition met — payout processing"
                : "✅ Payout completed successfully"}
            </p>
            {payoutAmount && (
              <p className="text-sm text-gray-400">
                Payout: {payoutAmount} USDC
              </p>
            )}
            {txSignature && (
              <a
                href={`https://explorer.solana.com/tx/${txSignature}?cluster=${network}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-solana-purple hover:underline"
              >
                View on Solana Explorer →
              </a>
            )}
          </div>
          {onDismiss && (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={onDismiss}
              className="text-gray-500 hover:text-gray-300"
            >
              ✕
            </Button>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

// ─── Policy Status Filter ───────────────────────────────────────────────────

const FILTER_OPTIONS: { value: PolicyStatus | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "triggered", label: "Triggered" },
  { value: "paid_out", label: "Paid Out" },
  { value: "expired", label: "Expired" },
  { value: "pending", label: "Pending" },
  { value: "cancelled", label: "Cancelled" },
];

interface PolicyStatusFilterProps {
  value: PolicyStatus | "all";
  onChange: (status: PolicyStatus | "all") => void;
}

export function PolicyStatusFilter({
  value,
  onChange,
}: PolicyStatusFilterProps) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {FILTER_OPTIONS.map((opt) => (
        <Button
          key={opt.value}
          variant={value === opt.value ? "default" : "ghost"}
          size="xs"
          onClick={() => onChange(opt.value)}
          className={
            value === opt.value
              ? "bg-emerald/20 text-emerald border-emerald/30"
              : "text-gray-400 hover:text-white"
          }
        >
          {opt.label}
        </Button>
      ))}
    </div>
  );
}

// ─── Weather Condition Summary ──────────────────────────────────────────────

interface WeatherConditionSummaryProps {
  snapshots: WeatherSnapshot[];
  droughtThreshold?: number | null;
  floodThreshold?: number | null;
}

export function WeatherConditionSummary({
  snapshots,
  droughtThreshold,
  floodThreshold,
}: WeatherConditionSummaryProps) {
  const rainfallSnapshots = snapshots.filter(
    (s) => s.metric_type === "rainfall" && s.status === "valid"
  );

  if (rainfallSnapshots.length === 0) {
    return (
      <div className="rounded-lg border border-white/10 bg-white/5 p-4">
        <p className="text-sm text-gray-400">No weather data available</p>
      </div>
    );
  }

  const totalRainfall = rainfallSnapshots.reduce((sum, s) => sum + s.value, 0);
  const latest = rainfallSnapshots[rainfallSnapshots.length - 1];
  const avgConfidence =
    rainfallSnapshots.reduce((sum, s) => sum + s.confidence, 0) /
    rainfallSnapshots.length;

  return (
    <div className="rounded-lg border border-white/10 bg-white/5 p-4 space-y-3">
      <h4 className="text-sm font-medium text-white">Weather Conditions</h4>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="text-gray-500">Cumulative Rainfall</p>
          <p className="text-white font-medium">
            {totalRainfall.toFixed(1)} mm
          </p>
        </div>
        <div>
          <p className="text-gray-500">Latest Reading</p>
          <p className="text-white font-medium">
            {latest.value.toFixed(2)} mm
          </p>
        </div>
        <div>
          <p className="text-gray-500">Data Points</p>
          <p className="text-white font-medium">{rainfallSnapshots.length}</p>
        </div>
        <div>
          <p className="text-gray-500">Avg Confidence</p>
          <p className="text-white font-medium">
            {(avgConfidence * 100).toFixed(0)}%
          </p>
        </div>
      </div>
      {droughtThreshold != null && (
        <div className="flex items-center gap-2 text-xs">
          <span className="text-amber-400">Drought threshold:</span>
          <span className="text-white">{droughtThreshold} mm</span>
          {totalRainfall < droughtThreshold && (
            <Badge
              variant="outline"
              className="bg-red-500/20 text-red-400 border-red-500/30"
            >
              Below threshold
            </Badge>
          )}
        </div>
      )}
      {floodThreshold != null && (
        <div className="flex items-center gap-2 text-xs">
          <span className="text-blue-400">Flood threshold:</span>
          <span className="text-white">{floodThreshold} mm</span>
          {totalRainfall > floodThreshold && (
            <Badge
              variant="outline"
              className="bg-red-500/20 text-red-400 border-red-500/30"
            >
              Above threshold
            </Badge>
          )}
        </div>
      )}
    </div>
  );
}
