"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useSupabase } from "@/components/providers/SupabaseProvider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import MarketplaceFilters, {
  type MarketplaceFilterValues,
} from "@/components/dashboard/MarketplaceFilters";
import OfferingCard from "@/components/dashboard/OfferingCard";
import OfferingDetail from "@/components/dashboard/OfferingDetail";
import InvestorPortfolio from "@/components/dashboard/InvestorPortfolio";
import OfferingCreateForm from "@/components/dashboard/OfferingCreateForm";
import OfferingManageDetail from "@/components/dashboard/OfferingManageDetail";
import {
  OfferingStatusBadge,
  FundingProgressBar,
  formatDate,
} from "@/components/dashboard/HarvestShared";
import { isDemoMode, DEMO_FARMER, DEMO_HARVEST_OFFERINGS } from "@/lib/demo";
import { authFetch } from "@/lib/auth-fetch";
import type { Farmer, HarvestOffering, LandPlot } from "@/lib/types";

type TabView = "browse" | "investments" | "offerings";

/**
 * Marketplace tab component — switches between Browse, My Investments,
 * and My Offerings views. Only renders when user is authenticated.
 */
export default function MarketplaceTab() {
  const { supabase, user, isDemo } = useSupabase();

  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabView>("browse");

  // Browse state
  const [offerings, setOfferings] = useState<HarvestOffering[]>([]);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [selectedOfferingId, setSelectedOfferingId] = useState<string | null>(null);
  const [filters, setFilters] = useState<MarketplaceFilterValues | null>(null);

  // My Offerings state
  const [myOfferings, setMyOfferings] = useState<HarvestOffering[]>([]);
  const [myOfferingsLoading, setMyOfferingsLoading] = useState(false);
  const [managingOfferingId, setManagingOfferingId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Load farmer profile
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
        // Farmer not found
      } finally {
        setLoading(false);
      }
    }
    loadFarmer();
  }, [supabase, user?.email, isDemo]);

  // Fetch marketplace offerings
  const fetchOfferings = useCallback(async () => {
    setBrowseLoading(true);
    try {
      if (isDemoMode()) {
        // Return demo offerings filtered to browsable statuses
        const demoItems = DEMO_HARVEST_OFFERINGS.filter(
          (o) => o.status === "open" || o.status === "funded",
        );
        setOfferings(demoItems);
        setBrowseLoading(false);
        return;
      }

      const params = new URLSearchParams();
      params.set("status", "open,funded");
      params.set("sort_by", "created_at");
      params.set("sort_order", "desc");

      if (filters) {
        if (filters.cropType) params.set("crop_type", filters.cropType);
        if (filters.minPrice) params.set("min_price", filters.minPrice);
        if (filters.maxPrice) params.set("max_price", filters.maxPrice);
        if (filters.sortBy === "price_low") {
          params.set("sort_by", "token_price_usdc");
          params.set("sort_order", "asc");
        } else if (filters.sortBy === "price_high") {
          params.set("sort_by", "token_price_usdc");
          params.set("sort_order", "desc");
        } else if (filters.sortBy === "funding") {
          params.set("sort_by", "tokens_sold");
          params.set("sort_order", "desc");
        } else if (filters.sortBy === "harvest_date") {
          params.set("sort_by", "expected_harvest_date");
          params.set("sort_order", "asc");
        }
      }

      const res = await authFetch(
        `/api/harvest/offerings?${params.toString()}`,
      );
      if (!res.ok) throw new Error("Failed to load offerings");
      const data = await res.json();
      let items: HarvestOffering[] = data.offerings ?? [];

      // Client-side filtering for fields not supported by API query params
      if (filters) {
        if (filters.minFunding) {
          const minPct = Number(filters.minFunding);
          items = items.filter(
            (o) =>
              o.total_token_supply > 0 &&
              (o.tokens_sold / o.total_token_supply) * 100 >= minPct,
          );
        }
        if (filters.maxFunding) {
          const maxPct = Number(filters.maxFunding);
          items = items.filter(
            (o) =>
              o.total_token_supply > 0 &&
              (o.tokens_sold / o.total_token_supply) * 100 <= maxPct,
          );
        }
        if (filters.minHarvestDate) {
          items = items.filter(
            (o) => o.expected_harvest_date >= filters.minHarvestDate,
          );
        }
        if (filters.maxHarvestDate) {
          items = items.filter(
            (o) => o.expected_harvest_date <= filters.maxHarvestDate,
          );
        }
      }

      setOfferings(items);
    } catch {
      // Silently fail — empty list
      setOfferings([]);
    } finally {
      setBrowseLoading(false);
    }
  }, [filters]);

  // Fetch my offerings
  const fetchMyOfferings = useCallback(async () => {
    setMyOfferingsLoading(true);
    try {
      if (isDemoMode()) {
        // In demo mode, show all offerings as the farmer's own
        setMyOfferings(DEMO_HARVEST_OFFERINGS);
        setMyOfferingsLoading(false);
        return;
      }

      const res = await authFetch("/api/harvest/my-offerings");
      if (!res.ok) throw new Error("Failed to load offerings");
      const data = await res.json();
      setMyOfferings(data.offerings ?? []);
    } catch {
      setMyOfferings([]);
    } finally {
      setMyOfferingsLoading(false);
    }
  }, []);

  // Load data when tab changes
  useEffect(() => {
    if (activeTab === "browse") fetchOfferings();
    if (activeTab === "offerings") fetchMyOfferings();
  }, [activeTab, fetchOfferings, fetchMyOfferings]);

  const handleFilterChange = useCallback((newFilters: MarketplaceFilterValues) => {
    setFilters(newFilters);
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

  // If viewing a specific offering detail (browse)
  if (selectedOfferingId) {
    return (
      <OfferingDetail
        offeringId={selectedOfferingId}
        onBack={() => setSelectedOfferingId(null)}
      />
    );
  }

  // If managing a specific offering (farmer)
  if (managingOfferingId) {
    return (
      <OfferingManageDetail
        offeringId={managingOfferingId}
        onBack={() => {
          setManagingOfferingId(null);
          fetchMyOfferings();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Tab header */}
      <Card className="border-white/10 bg-white/5">
        <CardHeader className="pb-0">
          <CardTitle className="text-white">🌾 Harvest Marketplace</CardTitle>
        </CardHeader>
        <CardContent className="pt-3">
          <div className="flex gap-1 rounded-lg bg-white/5 p-1">
            {(["browse", "investments", "offerings"] as const).map((tab) => (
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
                {tab === "browse"
                  ? "Browse"
                  : tab === "investments"
                    ? "My Investments"
                    : "My Offerings"}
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
        {activeTab === "browse" && (
          <BrowseView
            offerings={offerings}
            loading={browseLoading}
            onFilterChange={handleFilterChange}
            onSelectOffering={(o) => setSelectedOfferingId(o.id)}
          />
        )}

        {activeTab === "investments" && <InvestorPortfolio />}

        {activeTab === "offerings" && (
          <MyOfferingsView
            offerings={myOfferings}
            loading={myOfferingsLoading}
            farmer={farmer}
            showCreateForm={showCreateForm}
            onToggleCreate={() => setShowCreateForm((v) => !v)}
            onManageOffering={(o) => setManagingOfferingId(o.id)}
            onOfferingCreated={() => {
              setShowCreateForm(false);
              fetchMyOfferings();
            }}
          />
        )}
      </motion.div>
    </div>
  );
}

// ─── Browse View ────────────────────────────────────────────────────────────

function BrowseView({
  offerings,
  loading,
  onFilterChange,
  onSelectOffering,
}: {
  offerings: HarvestOffering[];
  loading: boolean;
  onFilterChange: (filters: MarketplaceFilterValues) => void;
  onSelectOffering: (offering: HarvestOffering) => void;
}) {
  return (
    <div className="space-y-4">
      <MarketplaceFilters onChange={onFilterChange} />

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="border-white/10 bg-white/5">
              <CardContent className="py-4">
                <Skeleton className="h-32 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : offerings.length === 0 ? (
        <Card className="border-white/10 bg-white/5">
          <CardContent className="py-8 text-center">
            <p className="text-sm text-gray-400">
              No offerings available. Check back later for new harvest
              investment opportunities.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {offerings.map((offering) => (
            <OfferingCard
              key={offering.id}
              offering={offering}
              onClick={onSelectOffering}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── My Offerings View ──────────────────────────────────────────────────────

function MyOfferingsView({
  offerings,
  loading,
  farmer,
  showCreateForm,
  onToggleCreate,
  onManageOffering,
  onOfferingCreated,
}: {
  offerings: HarvestOffering[];
  loading: boolean;
  farmer: Farmer | null;
  showCreateForm: boolean;
  onToggleCreate: () => void;
  onManageOffering: (offering: HarvestOffering) => void;
  onOfferingCreated: () => void;
}) {
  const canCreate =
    farmer?.profile_complete &&
    farmer.land_plots.length > 0 &&
    farmer.kast_wallet_address;

  return (
    <div className="space-y-4">
      {/* Create offering toggle */}
      {canCreate && (
        <Button
          variant={showCreateForm ? "outline" : "default"}
          onClick={onToggleCreate}
          className={
            showCreateForm
              ? "border-white/10 text-gray-300"
              : "bg-emerald text-white hover:bg-emerald-dark"
          }
        >
          {showCreateForm ? "← Back to Offerings" : "Tokenize Harvest"}
        </Button>
      )}

      {/* Create form */}
      {showCreateForm && farmer && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          <OfferingCreateForm
            farmerId={farmer.id}
            landPlots={farmer.land_plots as LandPlot[]}
            onOfferingCreated={onOfferingCreated}
          />
        </motion.div>
      )}

      {/* Offerings list */}
      {!showCreateForm && (
        <>
          {loading ? (
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <Card key={i} className="border-white/10 bg-white/5">
                  <CardContent className="py-4">
                    <Skeleton className="h-24 w-full" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : offerings.length === 0 ? (
            <Card className="border-white/10 bg-white/5">
              <CardContent className="py-8 text-center space-y-3">
                <p className="text-sm text-gray-400">
                  You haven&apos;t created any harvest offerings yet.
                </p>
                {canCreate && (
                  <Button
                    onClick={onToggleCreate}
                    className="bg-emerald text-white hover:bg-emerald-dark"
                  >
                    Create Your First Offering
                  </Button>
                )}
                {!canCreate && (
                  <p className="text-xs text-gray-500">
                    Complete your profile with a land plot and wallet address to
                    create offerings.
                  </p>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {offerings.map((offering) => (
                <motion.div
                  key={offering.id}
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  transition={{ duration: 0.15 }}
                >
                  <Card
                    className="border-white/10 bg-white/5 cursor-pointer transition-colors hover:bg-white/8"
                    onClick={() => onManageOffering(offering)}
                  >
                    <CardContent className="py-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-white capitalize">
                          {offering.crop_type}
                        </span>
                        <OfferingStatusBadge status={offering.status} />
                      </div>
                      <FundingProgressBar
                        tokensSold={offering.tokens_sold}
                        totalTokenSupply={offering.total_token_supply}
                      />
                      <div className="flex items-center justify-between text-xs text-gray-500">
                        <span>
                          Created {formatDate(offering.created_at)}
                        </span>
                        <span>
                          Harvest: {formatDate(offering.expected_harvest_date)}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
