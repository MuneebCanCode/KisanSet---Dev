"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Table,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { authFetch } from "@/lib/auth-fetch";
import type { Loan, LoanStatus } from "@/lib/types";

interface LoanHistoryTableProps {
  loans: (Loan & { insurance_premium_usdc?: number })[];
  onRepaid?: () => void;
}

const STATUS_BADGE_STYLES: Record<LoanStatus, string> = {
  disbursed: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  pending: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  tx_failed: "bg-red-500/20 text-red-400 border-red-500/30",
  repaid: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  defaulted: "bg-gray-500/20 text-gray-400 border-gray-500/30",
};

function getRemainingDays(dueDate: string | null): number | null {
  if (!dueDate) return null;
  const now = new Date();
  const due = new Date(dueDate);
  const diffMs = due.getTime() - now.getTime();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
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
 * Displays all loans for the farmer with color-coded status badges,
 * clickable Solana Explorer links, remaining days for disbursed loans,
 * and a "Mark as Repaid" button for disbursed loans.
 */
export default function LoanHistoryTable({
  loans,
  onRepaid,
}: LoanHistoryTableProps) {
  const [repayingLoanId, setRepayingLoanId] = useState<string | null>(null);
  const [repaidLoanIds, setRepaidLoanIds] = useState<Set<string>>(new Set());
  const [repayError, setRepayError] = useState<string | null>(null);

  const network =
    typeof window !== "undefined"
      ? (process.env.NEXT_PUBLIC_SOLANA_NETWORK ?? "devnet")
      : "devnet";

  async function handleMarkRepaid(loan: Loan) {
    setRepayingLoanId(loan.id);
    setRepayError(null);

    try {
      const res = await authFetch("/api/loan/repaid", {
        method: "POST",
        body: JSON.stringify({
          loanId: loan.id,
          // The loanAccountAddress is derived server-side from the loan data.
          // We pass a placeholder that the API route can use to look up the
          // on-chain account. In practice, this would be derived from the
          // verification session's ipfs_hash and farmer wallet.
          loanAccountAddress: loan.solana_tx_signature
            ? loan.solana_tx_signature.slice(0, 44)
            : "",
        }),
      });

      if (res.ok) {
        setRepaidLoanIds((prev) => new Set(prev).add(loan.id));
        onRepaid?.();
      } else {
        const body = await res.json().catch(() => ({}));
        setRepayError(body.error ?? `Failed to mark as repaid (${res.status})`);
      }
    } catch {
      setRepayError("An unexpected error occurred.");
    } finally {
      setRepayingLoanId(null);
    }
  }

  return (
    <Card className="border-white/10 bg-white/5">
      <CardHeader>
        <CardTitle className="text-white">Loan History</CardTitle>
      </CardHeader>
      <CardContent>
        {repayError && (
          <p className="mb-3 text-sm text-red-400" role="alert">
            {repayError}
          </p>
        )}

        <Table>
          <TableHeader>
            <TableRow className="border-white/10 hover:bg-transparent">
              <TableHead className="text-gray-400">Amount</TableHead>
              <TableHead className="text-gray-400">Status</TableHead>
              <TableHead className="text-gray-400">Insurance</TableHead>
              <TableHead className="text-gray-400">Disbursed</TableHead>
              <TableHead className="text-gray-400">Due Date</TableHead>
              <TableHead className="text-gray-400">Remaining</TableHead>
              <TableHead className="text-gray-400">Transaction</TableHead>
              <TableHead className="text-gray-400">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <motion.tbody
            className="[&_tr:last-child]:border-0"
            initial="hidden"
            animate="visible"
            variants={{
              hidden: {},
              visible: {
                transition: { staggerChildren: 0.06 },
              },
            }}
          >
            {loans.map((loan) => {
              const effectiveStatus = repaidLoanIds.has(loan.id)
                ? "repaid"
                : loan.status;
              const remaining =
                effectiveStatus === "disbursed"
                  ? getRemainingDays(loan.due_date)
                  : null;

              return (
                <motion.tr
                  key={loan.id}
                  className="border-white/10 hover:bg-white/5 border-b transition-colors"
                  variants={{
                    hidden: { opacity: 0, y: 10 },
                    visible: { opacity: 1, y: 0 },
                  }}
                  transition={{ duration: 0.3 }}
                >
                  {/* Amount */}
                  <TableCell className="text-white font-medium">
                    {loan.amount_usdc} USDC
                    {loan.insurance_premium_usdc != null && (
                      <span className="block text-xs text-gray-500">
                        Net: {(loan.amount_usdc - loan.insurance_premium_usdc).toFixed(2)} USDC
                      </span>
                    )}
                  </TableCell>

                  {/* Status Badge */}
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={
                        STATUS_BADGE_STYLES[effectiveStatus as LoanStatus] ??
                        STATUS_BADGE_STYLES.pending
                      }
                    >
                      {effectiveStatus}
                    </Badge>
                  </TableCell>

                  {/* Insurance Badge */}
                  <TableCell>
                    {loan.insurance_premium_usdc != null ? (
                      <Badge
                        variant="outline"
                        className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
                      >
                        Insured
                      </Badge>
                    ) : (
                      <span className="text-gray-500">—</span>
                    )}
                  </TableCell>

                  {/* Disbursement Date */}
                  <TableCell className="text-gray-400">
                    {formatDate(loan.disbursed_at)}
                  </TableCell>

                  {/* Due Date */}
                  <TableCell className="text-gray-400">
                    {formatDate(loan.due_date)}
                  </TableCell>

                  {/* Remaining Days */}
                  <TableCell className="text-gray-400">
                    {remaining !== null ? (
                      <span
                        className={
                          remaining <= 7 ? "text-yellow-400" : "text-gray-400"
                        }
                      >
                        {remaining} day{remaining !== 1 ? "s" : ""}
                      </span>
                    ) : (
                      "—"
                    )}
                  </TableCell>

                  {/* Transaction Signature */}
                  <TableCell>
                    {loan.solana_tx_signature ? (
                      <a
                        href={`https://explorer.solana.com/tx/${loan.solana_tx_signature}?cluster=${network}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-solana-purple hover:underline"
                      >
                        {loan.solana_tx_signature.slice(0, 8)}…
                      </a>
                    ) : (
                      <span className="text-gray-500">—</span>
                    )}
                  </TableCell>

                  {/* Actions */}
                  <TableCell>
                    {effectiveStatus === "disbursed" && (
                      <Button
                        onClick={() => handleMarkRepaid(loan)}
                        disabled={repayingLoanId === loan.id}
                        variant="outline"
                        size="xs"
                        className="border-blue-400/30 text-blue-400 hover:bg-blue-400/10"
                      >
                        {repayingLoanId === loan.id
                          ? "Processing…"
                          : "Mark as Repaid"}
                      </Button>
                    )}
                  </TableCell>
                </motion.tr>
              );
            })}
          </motion.tbody>
        </Table>
      </CardContent>
    </Card>
  );
}
