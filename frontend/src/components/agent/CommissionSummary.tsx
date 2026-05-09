"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { authFetch } from "@/lib/auth-fetch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { isDemoMode, DEMO_COMMISSION_SUMMARY } from "@/lib/demo";
import type { CommissionSummary as CommissionSummaryType } from "@/lib/types";

export default function CommissionSummary() {
  const [summary, setSummary] = useState<CommissionSummaryType | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchSummary = useCallback(async () => {
    if (isDemoMode()) {
      setSummary(DEMO_COMMISSION_SUMMARY as CommissionSummaryType);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const res = await authFetch("/api/agent/commissions/summary");
      if (res.ok) {
        setSummary(await res.json());
      }
    } catch {
      // silently fail
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  if (isLoading) {
    return (
      <div className="grid gap-4 sm:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
    );
  }

  if (!summary) {
    return null;
  }

  const cards = [
    { label: "Total Earned", value: summary.total_earned, color: "text-emerald-400" },
    { label: "Pending", value: summary.total_pending, color: "text-yellow-400" },
    { label: "Paid Out", value: summary.total_paid, color: "text-purple-400" },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        {cards.map((card, i) => (
          <motion.div
            key={card.label}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.1 }}
          >
            <Card className="border-white/10 bg-white/5">
              <CardContent className="p-5">
                <p className="text-xs text-gray-500 uppercase tracking-wide">{card.label}</p>
                <p className={`text-2xl font-bold mt-1 ${card.color}`}>
                  {card.value.toFixed(2)} <span className="text-sm font-normal">USDC</span>
                </p>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Breakdown by operation type */}
      {summary.count_by_operation_type && (
        <Card className="border-white/10 bg-white/5">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-gray-400">Operations Breakdown</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {Object.entries(summary.count_by_operation_type).map(([type, count]) => (
                <div key={type} className="text-center">
                  <p className="text-lg font-semibold text-white">{count}</p>
                  <p className="text-[10px] text-gray-500 capitalize">{type.replace("_", " ")}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
