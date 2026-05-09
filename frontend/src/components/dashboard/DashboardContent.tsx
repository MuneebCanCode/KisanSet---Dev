"use client";

import { Suspense, useCallback, useState } from "react";
import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import { Skeleton } from "@/components/ui/skeleton";
import type { VerificationSession } from "@/lib/types";

// Lazy-load PhantomConnectButton (browser-only wallet connection)
const PhantomConnectButton = dynamic(
  () => import("@/components/shared/PhantomConnectButton"),
  {
    ssr: false,
    loading: () => <Skeleton className="h-9 w-36 rounded-lg" />,
  }
);

// Lazy-load VerificationSection (uses Realtime + Framer Motion)
const VerificationSection = dynamic(
  () => import("@/components/dashboard/VerificationSection"),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-3 rounded-xl border border-white/10 bg-white/5 p-6">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-64" />
        <Skeleton className="h-10 w-40" />
      </div>
    ),
  }
);

// Lazy-load LoanSection (uses Supabase client for fetching loans)
const LoanSection = dynamic(
  () => import("@/components/dashboard/LoanSection"),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-3 rounded-xl border border-white/10 bg-white/5 p-6">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-64" />
      </div>
    ),
  }
);

// Lazy-load InsuranceTab (uses Supabase + Solana wallet adapter)
const InsuranceTab = dynamic(
  () => import("@/components/dashboard/InsuranceTab"),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-3 rounded-xl border border-white/10 bg-white/5 p-6">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-64" />
      </div>
    ),
  }
);

// Lazy-load MarketplaceTab (uses Supabase + Solana wallet adapter + Realtime)
const MarketplaceTab = dynamic(
  () => import("@/components/dashboard/MarketplaceTab"),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-3 rounded-xl border border-white/10 bg-white/5 p-6">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-64" />
      </div>
    ),
  }
);

/**
 * Main dashboard content — client component wrapper that handles
 * dynamic imports with ssr: false (required in Next.js 16).
 *
 * Tracks the current verification session and passes it to LoanSection
 * so the loan request form is shown when verification is complete.
 */
export default function DashboardContent() {
  const [verificationSession, setVerificationSession] =
    useState<VerificationSession | null>(null);

  const handleSessionChange = useCallback(
    (session: VerificationSession | null) => {
      setVerificationSession(session);
    },
    []
  );

  return (
    <motion.div
      className="min-h-screen bg-[#0A0F0D]"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
    >
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-white/10 bg-[#0A0F0D]/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <h1 className="text-xl font-bold text-white">
            Kisan<span className="text-emerald">Set</span>
          </h1>
          <div className="flex items-center gap-3">
            <Suspense fallback={<Skeleton className="h-9 w-36 rounded-lg" />}>
              <PhantomConnectButton />
            </Suspense>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-2">
          {/* Verification Section */}
          <div>
            <VerificationSection onSessionChange={handleSessionChange} />
          </div>

          {/* Loan Section */}
          <div>
            <LoanSection session={verificationSession} />
          </div>

          {/* Insurance Section — spans full width */}
          <div className="lg:col-span-2">
            <InsuranceTab />
          </div>

          {/* Marketplace Section — spans full width */}
          <div className="lg:col-span-2">
            <MarketplaceTab />
          </div>
        </div>
      </main>
    </motion.div>
  );
}
