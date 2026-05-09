"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Skeleton } from "@/components/ui/skeleton";
import { useAgent } from "@/hooks/useAgent";
import AgentSidebar, { type AgentView } from "./AgentSidebar";
import AgentMobileNav from "./AgentMobileNav";
import QuickActionCards from "./QuickActionCards";
import FarmerList from "./FarmerList";
import FarmerDetail from "./FarmerDetail";
import FarmerOnboardForm from "./FarmerOnboardForm";
import CommissionSummary from "./CommissionSummary";
import CommissionHistory from "./CommissionHistory";

export default function AgentDashboardContent() {
  const { agent, isLoading } = useAgent();
  const [activeView, setActiveView] = useState<AgentView>("farmers");
  const [selectedFarmerId, setSelectedFarmerId] = useState<string | null>(null);

  function handleViewChange(view: AgentView) {
    setActiveView(view);
    if (view !== "farmer-detail") {
      setSelectedFarmerId(null);
    }
  }

  function handleFarmerSelect(farmerId: string) {
    setSelectedFarmerId(farmerId);
    setActiveView("farmer-detail");
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0A0F0D] flex items-center justify-center">
        <div className="space-y-4 w-full max-w-md px-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    );
  }

  if (!agent) {
    return (
      <div className="min-h-screen bg-[#0A0F0D] flex items-center justify-center">
        <p className="text-gray-400">Agent profile not found.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0F0D]">
      {/* Sidebar (desktop) */}
      <AgentSidebar agent={agent} activeView={activeView} onViewChange={handleViewChange} />

      {/* Mobile Nav */}
      <AgentMobileNav activeView={activeView} onViewChange={handleViewChange} />

      {/* Main Content */}
      <main className="lg:pl-64 pb-20 lg:pb-0">
        {/* Header */}
        <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0A0F0D]/80 backdrop-blur-md">
          <div className="flex h-16 items-center justify-between px-4 sm:px-6 lg:px-8">
            <div className="lg:hidden">
              <h1 className="text-lg font-bold text-white">
                Kisan<span className="text-emerald-400">Set</span>
                <span className="text-xs text-purple-400 ml-2">Agent</span>
              </h1>
            </div>
            <div className="hidden lg:block">
              <h2 className="text-lg font-semibold text-white capitalize">
                {activeView === "farmer-detail" ? "Farmer Detail" : activeView}
              </h2>
            </div>
            <div className="text-sm text-gray-500">
              {agent.location_area}
            </div>
          </div>
        </header>

        {/* Content Area */}
        <div className="px-4 py-6 sm:px-6 lg:px-8">
          <motion.div
            key={activeView + (selectedFarmerId || "")}
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.2 }}
          >
            {activeView === "farmers" && (
              <div className="space-y-6">
                <QuickActionCards onNavigate={handleViewChange} />
                <FarmerList onFarmerSelect={handleFarmerSelect} />
              </div>
            )}

            {activeView === "onboard" && (
              <FarmerOnboardForm onSuccess={() => handleViewChange("farmers")} />
            )}

            {activeView === "commissions" && (
              <div className="space-y-6">
                <CommissionSummary />
                <CommissionHistory />
              </div>
            )}

            {activeView === "farmer-detail" && selectedFarmerId && (
              <FarmerDetail
                farmerId={selectedFarmerId}
                onBack={() => handleViewChange("farmers")}
              />
            )}
          </motion.div>
        </div>
      </main>
    </div>
  );
}
