"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { authFetch } from "@/lib/auth-fetch";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import type { Farmer } from "@/lib/types";
import ProxyVerificationPanel from "./ProxyVerificationPanel";
import ProxyLoanPanel from "./ProxyLoanPanel";
import ProxyInsurancePanel from "./ProxyInsurancePanel";
import ProxyHarvestPanel from "./ProxyHarvestPanel";
import ProxySettlementPanel from "./ProxySettlementPanel";

interface FarmerDetailProps {
  farmerId: string;
  onBack: () => void;
}

type ProxyPanel = "none" | "verification" | "loan" | "insurance" | "harvest" | "settlement";

export default function FarmerDetail({ farmerId, onBack }: FarmerDetailProps) {
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activePanel, setActivePanel] = useState<ProxyPanel>("none");

  // Wallet connection state
  const [walletInput, setWalletInput] = useState("");
  const [isConnectingWallet, setIsConnectingWallet] = useState(false);
  const [walletMessage, setWalletMessage] = useState<{ success: boolean; text: string } | null>(null);

  const fetchFarmer = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await authFetch(`/api/agent/farmers/${farmerId}`);
      if (res.ok) {
        const data = await res.json();
        setFarmer(data.farmer || data);
      }
    } catch {
      // silently fail
    } finally {
      setIsLoading(false);
    }
  }, [farmerId]);

  useEffect(() => {
    fetchFarmer();
  }, [fetchFarmer]);

  // Connect Phantom wallet via browser extension
  async function handleConnectPhantom() {
    setIsConnectingWallet(true);
    setWalletMessage(null);

    try {
      const phantom = (window as any)?.solana;
      if (!phantom?.isPhantom) {
        setWalletMessage({ success: false, text: "Phantom wallet not detected. Please install the Phantom browser extension." });
        setIsConnectingWallet(false);
        return;
      }

      const response = await phantom.connect();
      const address = response.publicKey.toString();

      // Save to backend
      const res = await authFetch(`/api/agent/farmers/${farmerId}/wallet`, {
        method: "PUT",
        body: JSON.stringify({ walletAddress: address }),
      });

      if (res.ok) {
        setWalletMessage({ success: true, text: `Wallet connected: ${address.slice(0, 8)}…${address.slice(-6)}` });
        // Refresh farmer data
        fetchFarmer();
      } else {
        const data = await res.json().catch(() => null);
        setWalletMessage({ success: false, text: data?.error || "Failed to save wallet address" });
      }
    } catch (err: any) {
      setWalletMessage({ success: false, text: err?.message || "Failed to connect Phantom wallet" });
    } finally {
      setIsConnectingWallet(false);
    }
  }

  // Manual wallet address entry
  async function handleManualWallet() {
    if (!walletInput.trim() || walletInput.trim().length < 32) {
      setWalletMessage({ success: false, text: "Please enter a valid Solana wallet address" });
      return;
    }

    setIsConnectingWallet(true);
    setWalletMessage(null);

    try {
      const res = await authFetch(`/api/agent/farmers/${farmerId}/wallet`, {
        method: "PUT",
        body: JSON.stringify({ walletAddress: walletInput.trim() }),
      });

      if (res.ok) {
        setWalletMessage({ success: true, text: "Wallet address saved successfully" });
        setWalletInput("");
        fetchFarmer();
      } else {
        const data = await res.json().catch(() => null);
        setWalletMessage({ success: false, text: data?.error || "Failed to save wallet address" });
      }
    } catch {
      setWalletMessage({ success: false, text: "Network error" });
    } finally {
      setIsConnectingWallet(false);
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (!farmer) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-400">Farmer not found.</p>
        <Button variant="outline" onClick={onBack} className="mt-4 border-white/10 text-gray-300">
          ← Back to list
        </Button>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      {/* Back button */}
      <Button variant="ghost" onClick={onBack} className="text-gray-400 hover:text-white -ml-2">
        ← Back to Farmers
      </Button>

      {/* Farmer Profile Card */}
      <Card className="border-white/10 bg-white/5">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-xl text-white">{farmer.full_name || "Unnamed Farmer"}</CardTitle>
            <Badge className={
              farmer.profile_complete
                ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
                : "bg-yellow-500/20 text-yellow-400 border-yellow-500/30"
            }>
              {farmer.profile_complete ? "Profile Complete" : "Profile Incomplete"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-gray-500">Phone</p>
              <p className="text-white">{farmer.phone_number || "—"}</p>
            </div>
            <div>
              <p className="text-gray-500">Wallet</p>
              <p className="text-white truncate">
                {farmer.kast_wallet_address
                  ? `${farmer.kast_wallet_address.slice(0, 8)}…${farmer.kast_wallet_address.slice(-6)}`
                  : "Not connected"}
              </p>
            </div>
            <div>
              <p className="text-gray-500">Land Plots</p>
              <p className="text-white">{farmer.land_plots?.length || 0} plots</p>
            </div>
            <div>
              <p className="text-gray-500">Joined</p>
              <p className="text-white">{new Date(farmer.created_at).toLocaleDateString()}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Phantom Wallet Connection — shown when farmer has no wallet */}
      {!farmer.kast_wallet_address && (
        <Card className="border-amber-500/20 bg-amber-500/5">
          <CardHeader className="pb-3">
            <CardTitle className="text-base text-amber-400">Connect Phantom Wallet</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-gray-400">
              This farmer needs a Phantom wallet to receive loan disbursements on Solana.
            </p>

            {walletMessage && (
              <div className={`rounded-lg px-4 py-3 text-sm ${
                walletMessage.success
                  ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                  : "border border-red-500/30 bg-red-500/10 text-red-400"
              }`}>
                {walletMessage.text}
              </div>
            )}

            {/* Option 1: Connect via Phantom extension */}
            <Button
              onClick={handleConnectPhantom}
              disabled={isConnectingWallet}
              className="w-full bg-purple-600 hover:bg-purple-700 text-white"
            >
              {isConnectingWallet ? "Connecting…" : "Connect Phantom Wallet"}
            </Button>

            {/* Option 2: Manual entry */}
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-white/10" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-[#0a0a0a] px-2 text-gray-500">or enter manually</span>
              </div>
            </div>

            <div className="flex gap-2">
              <Input
                value={walletInput}
                onChange={(e) => setWalletInput(e.target.value)}
                placeholder="Solana wallet address"
                className="bg-white/5 border-white/10 text-white placeholder:text-gray-500 flex-1"
              />
              <Button
                onClick={handleManualWallet}
                disabled={isConnectingWallet || !walletInput.trim()}
                variant="outline"
                className="border-amber-500/30 text-amber-400 hover:bg-amber-500/10"
              >
                Save
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Action Buttons */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {([
          { panel: "verification" as ProxyPanel, label: "Verify", color: "border-purple-500/30 text-purple-400 hover:bg-purple-500/10" },
          { panel: "loan" as ProxyPanel, label: "Loan", color: "border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10" },
          { panel: "insurance" as ProxyPanel, label: "Insurance", color: "border-blue-500/30 text-blue-400 hover:bg-blue-500/10" },
          { panel: "harvest" as ProxyPanel, label: "Harvest", color: "border-yellow-500/30 text-yellow-400 hover:bg-yellow-500/10" },
          { panel: "settlement" as ProxyPanel, label: "Settle", color: "border-orange-500/30 text-orange-400 hover:bg-orange-500/10" },
        ]).map((action) => (
          <Button
            key={action.panel}
            variant="outline"
            size="sm"
            onClick={() => setActivePanel(activePanel === action.panel ? "none" : action.panel)}
            className={`${action.color} ${activePanel === action.panel ? "ring-1 ring-white/20" : ""}`}
          >
            {action.label}
          </Button>
        ))}
      </div>

      {/* Proxy Operation Panels */}
      {activePanel === "verification" && <ProxyVerificationPanel farmerId={farmerId} />}
      {activePanel === "loan" && (
        <ProxyLoanPanel farmerId={farmerId} walletAddress={farmer.kast_wallet_address} />
      )}
      {activePanel === "insurance" && <ProxyInsurancePanel farmerId={farmerId} />}
      {activePanel === "harvest" && <ProxyHarvestPanel farmerId={farmerId} />}
      {activePanel === "settlement" && <ProxySettlementPanel farmerId={farmerId} />}
    </motion.div>
  );
}
