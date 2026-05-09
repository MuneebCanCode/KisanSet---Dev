"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useSupabase } from "@/components/providers/SupabaseProvider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import InsurancePolicyCard from "@/components/dashboard/InsurancePolicyCard";
import InsurancePolicyDetail from "@/components/dashboard/InsurancePolicyDetail";
import {
  PolicyStatusFilter,
  PayoutNotificationBanner,
} from "@/components/dashboard/InsuranceShared";
import {
  isDemoMode,
  DEMO_INSURANCE_POLICIES,
} from "@/lib/demo";
import { apiUrl } from "@/lib/api";
import type { InsurancePolicy, PolicyStatus } from "@/lib/types";

interface InsurancePoliciesListProps {
  farmerId: string;
}

/**
 * Fetches and displays all insurance policies with filtering,
 * pagination, and Realtime subscription for status updates.
 */
export default function InsurancePoliciesList({
  farmerId,
}: InsurancePoliciesListProps) {
  const { supabase } = useSupabase();

  const [policies, setPolicies] = useState<InsurancePolicy[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<PolicyStatus | "all">("all");
  const [selectedPolicy, setSelectedPolicy] =
    useState<InsurancePolicy | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [notification, setNotification] = useState<InsurancePolicy | null>(
    null
  );

  const unsubRef = useRef<(() => void) | null>(null);

  // Fetch policies
  const fetchPolicies = useCallback(
    async (append = false) => {
      if (isDemoMode()) {
        setPolicies(DEMO_INSURANCE_POLICIES);
        setLoading(false);
        return;
      }

      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        let url = apiUrl("/api/insurance/policies?limit=20");
        if (append && cursor) {
          url += `&cursor=${encodeURIComponent(cursor)}`;
        }

        const res = await fetch(url);
        if (!res.ok) throw new Error("Failed to fetch policies");

        const data = await res.json();
        const fetched: InsurancePolicy[] = data.policies ?? [];

        if (append) {
          setPolicies((prev) => [...prev, ...fetched]);
        } else {
          setPolicies(fetched);
        }

        if (fetched.length > 0) {
          setCursor(fetched[fetched.length - 1].created_at);
        }
        setHasMore(fetched.length === 20);
      } catch {
        // Silently fail — policies will be empty
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [cursor]
  );

  useEffect(() => {
    fetchPolicies();
  }, []);

  // Supabase Realtime subscription for policy updates
  useEffect(() => {
    if (isDemoMode() || !supabase) return;

    const channel = supabase
      .channel("insurance-policies-updates")
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "insurance_policies",
          filter: `farmer_id=eq.${farmerId}`,
        },
        (payload) => {
          const updated = payload.new as InsurancePolicy;

          // Update in list
          setPolicies((prev) =>
            prev.map((p) => (p.id === updated.id ? updated : p))
          );

          // Update selected if viewing
          setSelectedPolicy((prev) =>
            prev?.id === updated.id ? updated : prev
          );

          // Show notification for triggered/paid_out
          if (
            updated.status === "triggered" ||
            updated.status === "paid_out"
          ) {
            setNotification(updated);
          }
        }
      )
      .subscribe();

    unsubRef.current = () => {
      supabase.removeChannel(channel);
    };

    return () => {
      unsubRef.current?.();
    };
  }, [supabase, farmerId]);

  // Filter policies
  const filteredPolicies =
    filter === "all"
      ? policies
      : policies.filter((p) => p.status === filter);

  // Detail view
  if (selectedPolicy) {
    return (
      <InsurancePolicyDetail
        policy={selectedPolicy}
        onBack={() => setSelectedPolicy(null)}
        onCancelled={() => {
          setSelectedPolicy(null);
          fetchPolicies();
        }}
      />
    );
  }

  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Payout notification banner */}
      <AnimatePresence>
        {notification && (
          <PayoutNotificationBanner
            status={notification.status}
            payoutAmount={notification.payout_amount_usdc}
            txSignature={notification.payout_tx_signature}
            onDismiss={() => setNotification(null)}
          />
        )}
      </AnimatePresence>

      {/* Filter */}
      <PolicyStatusFilter value={filter} onChange={setFilter} />

      {/* Policy cards */}
      {filteredPolicies.length === 0 ? (
        <Card className="border-white/10 bg-white/5">
          <CardContent className="py-8 text-center">
            <p className="text-sm text-gray-400">
              {filter === "all"
                ? "No insurance policies yet"
                : `No ${filter} policies`}
            </p>
          </CardContent>
        </Card>
      ) : (
        <motion.div
          className="space-y-3"
          initial="hidden"
          animate="visible"
          variants={{
            hidden: {},
            visible: { transition: { staggerChildren: 0.05 } },
          }}
        >
          {filteredPolicies.map((policy) => (
            <motion.div
              key={policy.id}
              variants={{
                hidden: { opacity: 0, y: 10 },
                visible: { opacity: 1, y: 0 },
              }}
            >
              <InsurancePolicyCard
                policy={policy}
                onClick={setSelectedPolicy}
              />
            </motion.div>
          ))}
        </motion.div>
      )}

      {/* Load more */}
      {hasMore && (
        <div className="text-center">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => fetchPolicies(true)}
            disabled={loadingMore}
            className="text-gray-400 hover:text-white"
          >
            {loadingMore ? "Loading…" : "Load More"}
          </Button>
        </div>
      )}
    </div>
  );
}
