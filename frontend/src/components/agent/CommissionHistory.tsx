"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { authFetch } from "@/lib/auth-fetch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { CommissionRecord } from "@/lib/types";

const OPERATION_TYPES = [
  { value: "", label: "All" },
  { value: "verification", label: "Verification" },
  { value: "loan_disbursement", label: "Loan" },
  { value: "insurance_purchase", label: "Insurance" },
  { value: "harvest_offering", label: "Harvest" },
  { value: "settlement", label: "Settlement" },
];

export default function CommissionHistory() {
  const [records, setRecords] = useState<CommissionRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filterType, setFilterType] = useState("");
  const [page, setPage] = useState(1);

  const fetchCommissions = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterType) params.set("operation_type", filterType);
      params.set("page", String(page));
      params.set("page_size", "20");

      const res = await authFetch(`/api/agent/commissions?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setRecords(data.commissions || data);
      }
    } catch {
      // silently fail
    } finally {
      setIsLoading(false);
    }
  }, [filterType, page]);

  useEffect(() => {
    fetchCommissions();
  }, [fetchCommissions]);

  return (
    <Card className="border-white/10 bg-white/5">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg text-white">Commission History</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Filters */}
        <div className="flex flex-wrap gap-1">
          {OPERATION_TYPES.map((op) => (
            <Button
              key={op.value}
              variant="outline"
              size="sm"
              onClick={() => { setFilterType(op.value); setPage(1); }}
              className={`text-xs ${
                filterType === op.value
                  ? "border-emerald-500/50 text-emerald-400"
                  : "border-white/10 text-gray-400"
              }`}
            >
              {op.label}
            </Button>
          ))}
        </div>

        {/* Table */}
        {isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12 w-full rounded-lg" />
            ))}
          </div>
        ) : records.length === 0 ? (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-center text-gray-500 py-8 text-sm"
          >
            No commission records found.
          </motion.p>
        ) : (
          <div className="space-y-2">
            {/* Header */}
            <div className="hidden sm:grid grid-cols-5 gap-2 px-3 py-2 text-xs text-gray-500 uppercase tracking-wide">
              <span>Date</span>
              <span>Farmer</span>
              <span>Operation</span>
              <span>Amount</span>
              <span>Status</span>
            </div>

            {/* Rows */}
            {records.map((record) => (
              <motion.div
                key={record.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="grid grid-cols-2 sm:grid-cols-5 gap-2 px-3 py-3 rounded-lg border border-white/5 bg-white/2 hover:bg-white/5 transition-colors"
              >
                <span className="text-xs text-gray-400">
                  {new Date(record.created_at).toLocaleDateString()}
                </span>
                <span className="text-xs text-white truncate">
                  {record.farmer_name || record.farmer_id.slice(0, 8)}
                </span>
                <span className="text-xs text-gray-300 capitalize">
                  {record.operation_type.replace("_", " ")}
                </span>
                <span className="text-xs text-emerald-400 font-medium">
                  {record.amount_usdc.toFixed(2)} USDC
                </span>
                <span>
                  <Badge className={
                    record.status === "paid"
                      ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
                      : record.status === "pending"
                      ? "bg-yellow-500/20 text-yellow-400 border-yellow-500/30"
                      : "bg-red-500/20 text-red-400 border-red-500/30"
                  }>
                    {record.status}
                  </Badge>
                </span>
              </motion.div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {records.length > 0 && (
          <div className="flex justify-between items-center pt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="border-white/10 text-gray-400"
            >
              Previous
            </Button>
            <span className="text-xs text-gray-500">Page {page}</span>
            <Button
              variant="outline"
              size="sm"
              disabled={records.length < 20}
              onClick={() => setPage((p) => p + 1)}
              className="border-white/10 text-gray-400"
            >
              Next
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
