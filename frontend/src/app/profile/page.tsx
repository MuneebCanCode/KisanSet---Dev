"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { useSupabase } from "@/components/providers/SupabaseProvider";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import WalletField from "@/components/profile/WalletField";
import LandPlotForm from "@/components/profile/LandPlotForm";
import { apiUrl } from "@/lib/api";
import type { Farmer, LandPlot } from "@/lib/types";

interface ProgressItem {
  label: string;
  complete: boolean;
}

export default function ProfilePage() {
  const router = useRouter();
  const { supabase, user } = useSupabase();

  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [landPlots, setLandPlots] = useState<LandPlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load existing farmer data
  useEffect(() => {
    if (!user?.email) return;

    async function loadFarmer() {
      if (!supabase) return;
      const { data, error: fetchError } = await supabase
        .from("farmers")
        .select("*")
        .eq("gmail_id", user!.email!)
        .single();

      if (fetchError && fetchError.code !== "PGRST116") {
        console.error("Failed to load farmer:", fetchError.message);
      }

      if (data) {
        const farmer = data as Farmer;
        setFullName(farmer.full_name ?? "");
        setPhoneNumber(farmer.phone_number ?? "");
        setWalletAddress(farmer.kast_wallet_address);
        setLandPlots(farmer.land_plots ?? []);
      }

      setLoading(false);
    }

    loadFarmer();
  }, [supabase, user]);

  const handleWalletChange = useCallback((address: string) => {
    setWalletAddress(address);
  }, []);

  // Progress indicator items
  const progressItems: ProgressItem[] = [
    { label: "Full Name", complete: fullName.trim().length > 0 },
    { label: "Phone Number", complete: phoneNumber.trim().length > 0 },
    { label: "KAST Wallet", complete: walletAddress !== null && walletAddress.length > 0 },
    { label: "Land Plots", complete: landPlots.length > 0 },
  ];

  const completedCount = progressItems.filter((item) => item.complete).length;
  const allComplete = completedCount === progressItems.length;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      // Get fresh access token for authenticated request
      let accessToken: string | undefined;
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        accessToken = data?.session?.access_token;
        if (!accessToken) {
          const { data: refreshData } = await supabase.auth.refreshSession();
          accessToken = refreshData?.session?.access_token;
        }
      }

      if (!accessToken) {
        setError("Not authenticated. Please log out and log in again.");
        setSubmitting(false);
        return;
      }

      const res = await fetch(apiUrl("/api/profile"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          full_name: fullName.trim(),
          phone_number: phoneNumber.trim(),
          kast_wallet_address: walletAddress,
          land_plots: landPlots.map((p) => ({
            id: p.id,
            center_lat: p.center_lat,
            center_lng: p.center_lng,
            radius_m: p.radius_m,
            crop_type: p.crop_type,
          })),
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? `Failed to save profile (${res.status})`);
        setSubmitting(false);
        return;
      }

      // Task 4.2.2: On successful profile submission, redirect to /dashboard
      router.push("/dashboard");
    } catch {
      setError("An unexpected error occurred. Please try again.");
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0A0F0D]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald border-t-transparent" />
      </div>
    );
  }

  return (
    <motion.div
      className="min-h-screen bg-[#0A0F0D] px-4 py-8"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
    >
      <div className="mx-auto max-w-2xl space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-bold text-white">
            Complete Your <span className="text-emerald">Profile</span>
          </h1>
          <p className="text-sm text-gray-400">
            Fill in your details to start using KisanSet
          </p>
        </div>

        {/* Progress Indicator */}
        <Card className="border-white/10 bg-white/5">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-gray-300">
              Profile Completion — {completedCount}/{progressItems.length}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {/* Progress bar */}
            <div className="mb-3 h-2 w-full rounded-full bg-white/10">
              <div
                className="h-2 rounded-full bg-emerald transition-all duration-300"
                style={{ width: `${(completedCount / progressItems.length) * 100}%` }}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {progressItems.map((item) => (
                <span
                  key={item.label}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                    item.complete
                      ? "bg-emerald/15 text-emerald"
                      : "bg-white/5 text-gray-500"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      item.complete ? "bg-emerald" : "bg-gray-600"
                    }`}
                  />
                  {item.label}
                </span>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Profile Form */}
        <form onSubmit={handleSubmit}>
          <Card className="border-white/10 bg-white/5">
            <CardContent className="space-y-6 pt-6">
              {/* Full Name */}
              <div className="space-y-2">
                <Label htmlFor="full_name" className="text-sm font-medium text-gray-300">
                  Full Name
                </Label>
                <Input
                  id="full_name"
                  type="text"
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
                />
              </div>

              {/* Phone Number */}
              <div className="space-y-2">
                <Label htmlFor="phone_number" className="text-sm font-medium text-gray-300">
                  Phone Number
                </Label>
                <Input
                  id="phone_number"
                  type="tel"
                  placeholder="e.g. +92 300 1234567"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
                />
              </div>

              {/* Wallet Field */}
              <WalletField
                currentWallet={walletAddress}
                onWalletChange={handleWalletChange}
              />

              {/* Land Plots */}
              <LandPlotForm plots={landPlots} onPlotsChange={setLandPlots} />

              {/* Error */}
              {error && (
                <p className="text-sm text-red-400" role="alert">
                  {error}
                </p>
              )}

              {/* Submit */}
              <Button
                type="submit"
                disabled={!allComplete || submitting}
                className="w-full bg-emerald text-white hover:bg-emerald-dark disabled:opacity-50"
                size="lg"
              >
                {submitting ? (
                  <span className="flex items-center gap-2">
                    <svg
                      className="h-4 w-4 animate-spin"
                      viewBox="0 0 24 24"
                      fill="none"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      />
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                      />
                    </svg>
                    Saving…
                  </span>
                ) : (
                  "Save Profile & Continue"
                )}
              </Button>
            </CardContent>
          </Card>
        </form>
      </div>
    </motion.div>
  );
}
