"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useSupabase } from "@/components/providers/SupabaseProvider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import InsurancePurchaseForm from "@/components/dashboard/InsurancePurchaseForm";
import InsurancePoliciesList from "@/components/dashboard/InsurancePoliciesList";
import { isDemoMode, DEMO_FARMER } from "@/lib/demo";
import type { Farmer } from "@/lib/types";

type TabView = "purchase" | "policies";

/**
 * Insurance tab component — switches between "Purchase" and "My Policies" views.
 * Only renders when farmer has completed profile (land plots + wallet).
 */
export default function InsuranceTab() {
  const { supabase, user, isDemo } = useSupabase();

  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabView>("purchase");

  useEffect(() => {
    if (isDemo || isDemoMode()) {
      setFarmer({
        ...DEMO_FARMER,
        profile_complete: true,
        kast_wallet_address: "DemoWallet1234567890abcdefghijklmnopqrstuvwx",
        land_plots: [
          {
            id: "demo-plot-1",
            center_lat: 32.5,
            center_lng: 73.0,
            radius_m: 500,
            crop_type: "wheat",
          },
        ],
      } as Farmer);
      setLoading(false);
      return;
    }

    if (!supabase || !user?.email) {
      setLoading(false);
      return;
    }

    async function loadFarmer() {
      try {
        const { data } = await supabase!
          .from("farmers")
          .select("*")
          .eq("gmail_id", user!.email!)
          .single();
        if (data) setFarmer(data as Farmer);
      } catch {
        // Farmer not found — leave null
      } finally {
        setLoading(false);
      }
    }
    loadFarmer();
  }, [supabase, user?.email, isDemo]);

  const handlePolicyCreated = useCallback(() => {
    setActiveTab("policies");
  }, []);

  if (loading) {
    return (
      <Card className="border-white/10 bg-white/5">
        <CardHeader>
          <Skeleton className="h-6 w-48" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-4 w-64" />
        </CardContent>
      </Card>
    );
  }

  // Don't render if farmer hasn't completed profile
  if (
    !farmer ||
    !farmer.profile_complete ||
    farmer.land_plots.length === 0 ||
    !farmer.kast_wallet_address
  ) {
    return (
      <Card className="border-white/10 bg-white/5">
        <CardHeader>
          <CardTitle className="text-white">
            🛡️ Weather Insurance
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-gray-400">
            Complete your profile with at least one land plot and a KAST wallet
            address to access weather insurance.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Tab header */}
      <Card className="border-white/10 bg-white/5">
        <CardHeader className="pb-0">
          <CardTitle className="text-white">🛡️ Weather Insurance</CardTitle>
        </CardHeader>
        <CardContent className="pt-3">
          <div className="flex gap-1 rounded-lg bg-white/5 p-1">
            {(["purchase", "policies"] as const).map((tab) => (
              <Button
                key={tab}
                variant="ghost"
                size="sm"
                onClick={() => setActiveTab(tab)}
                className={`flex-1 ${
                  activeTab === tab
                    ? "bg-emerald/20 text-emerald"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                {tab === "purchase" ? "Purchase" : "My Policies"}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Tab content */}
      <motion.div
        key={activeTab}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
      >
        {activeTab === "purchase" ? (
          <InsurancePurchaseForm
            farmerId={farmer.id}
            landPlots={farmer.land_plots}
            onPolicyCreated={handlePolicyCreated}
          />
        ) : (
          <InsurancePoliciesList farmerId={farmer.id} />
        )}
      </motion.div>
    </div>
  );
}
