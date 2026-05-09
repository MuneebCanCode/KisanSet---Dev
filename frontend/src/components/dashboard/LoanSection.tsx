"use client";

import { useCallback, useEffect, useState } from "react";
import { useSupabase } from "@/components/providers/SupabaseProvider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import LoanRequestForm from "@/components/dashboard/LoanRequestForm";
import LoanHistoryTable from "@/components/dashboard/LoanHistoryTable";
import type { Farmer, Loan, VerificationSession } from "@/lib/types";

interface LoanSectionProps {
  session: VerificationSession | null;
}

/**
 * Loan management section on the desktop dashboard.
 *
 * Conditionally renders the loan request form when a verification session
 * is "complete" with a valid cnft_mint_address. Always shows the loan
 * history table below when farmer data is available.
 */
export default function LoanSection({ session }: LoanSectionProps) {
  const { supabase, user } = useSupabase();

  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchFarmerAndLoans = useCallback(async () => {
    if (!user?.email) {
      setLoading(false);
      return;
    }

    try {
      // Fetch farmer record
      const { data: farmerData } = await supabase
        .from("farmers")
        .select("*")
        .eq("gmail_id", user.email)
        .single();

      if (!farmerData) {
        setLoading(false);
        return;
      }

      setFarmer(farmerData as Farmer);

      // Fetch loans for this farmer
      const { data: loansData } = await supabase
        .from("loans")
        .select("*")
        .eq("farmer_id", farmerData.id)
        .order("created_at", { ascending: false });

      setLoans((loansData as Loan[]) ?? []);
    } catch (err) {
      console.error("Failed to fetch farmer/loans:", err);
    } finally {
      setLoading(false);
    }
  }, [supabase, user?.email]);

  useEffect(() => {
    fetchFarmerAndLoans();
  }, [fetchFarmerAndLoans]);

  const canRequestLoan =
    session?.status === "complete" && !!session.cnft_mint_address;

  const handleLoanRepaid = useCallback(() => {
    // Re-fetch loans after a repayment
    fetchFarmerAndLoans();
  }, [fetchFarmerAndLoans]);

  if (loading) {
    return (
      <Card className="border-white/10 bg-white/5">
        <CardHeader>
          <CardTitle className="text-white">Loan Management</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-gray-400">Loading loan data…</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Loan Request Form — only when verification is complete */}
      {canRequestLoan && farmer && session ? (
        <LoanRequestForm
          farmerId={farmer.id}
          verificationSessionId={session.id}
          onLoanCreated={fetchFarmerAndLoans}
        />
      ) : (
        <Card className="border-white/10 bg-white/5">
          <CardHeader>
            <CardTitle className="text-white">Loan Management</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-gray-400">
              Complete a verification to unlock micro-loan options.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Loan History Table — always shown when there are loans */}
      {loans.length > 0 && (
        <LoanHistoryTable loans={loans} onRepaid={handleLoanRepaid} />
      )}
    </div>
  );
}
