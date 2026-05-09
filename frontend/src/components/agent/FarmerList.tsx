"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { authFetch } from "@/lib/auth-fetch";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isDemoMode } from "@/lib/demo";
import { DEMO_AGENT_FARMERS } from "@/lib/demo";
import type { FarmerWithStats } from "@/lib/types";
import FarmerListItem from "./FarmerListItem";

interface FarmerListProps {
  onFarmerSelect: (farmerId: string) => void;
}

export default function FarmerList({ onFarmerSelect }: FarmerListProps) {
  const [farmers, setFarmers] = useState<FarmerWithStats[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterComplete, setFilterComplete] = useState<boolean | null>(null);

  const fetchFarmers = useCallback(async () => {
    if (isDemoMode()) {
      setFarmers(DEMO_AGENT_FARMERS as unknown as FarmerWithStats[]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (filterComplete !== null) params.set("profile_complete", String(filterComplete));

      const res = await authFetch(`/api/agent/farmers?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setFarmers(data.farmers || data);
      }
    } catch {
      // silently fail
    } finally {
      setIsLoading(false);
    }
  }, [search, filterComplete]);

  useEffect(() => {
    fetchFarmers();
  }, [fetchFarmers]);

  return (
    <Card className="border-white/10 bg-white/5">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg text-white">My Farmers</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Search & Filters */}
        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            placeholder="Search by name or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 bg-white/5 border-white/10 text-white placeholder:text-gray-500"
          />
          <div className="flex gap-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setFilterComplete(null)}
              className={`text-xs ${filterComplete === null ? "border-emerald-500/50 text-emerald-400" : "border-white/10 text-gray-400"}`}
            >
              All
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setFilterComplete(true)}
              className={`text-xs ${filterComplete === true ? "border-emerald-500/50 text-emerald-400" : "border-white/10 text-gray-400"}`}
            >
              Complete
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setFilterComplete(false)}
              className={`text-xs ${filterComplete === false ? "border-emerald-500/50 text-emerald-400" : "border-white/10 text-gray-400"}`}
            >
              Incomplete
            </Button>
          </div>
        </div>

        {/* List */}
        {isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full rounded-lg" />
            ))}
          </div>
        ) : farmers.length === 0 ? (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-center text-gray-500 py-8 text-sm"
          >
            No farmers found. Onboard your first farmer to get started.
          </motion.p>
        ) : (
          <div className="space-y-2">
            {farmers.map((farmer) => (
              <FarmerListItem
                key={farmer.id}
                farmer={farmer}
                onSelect={onFarmerSelect}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
