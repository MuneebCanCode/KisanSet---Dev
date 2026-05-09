"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface MarketplaceFilterValues {
  cropType: string;
  minPrice: string;
  maxPrice: string;
  minFunding: string;
  maxFunding: string;
  minHarvestDate: string;
  maxHarvestDate: string;
  sortBy: "newest" | "price_low" | "price_high" | "funding" | "harvest_date";
}

const DEFAULT_FILTERS: MarketplaceFilterValues = {
  cropType: "",
  minPrice: "",
  maxPrice: "",
  minFunding: "",
  maxFunding: "",
  minHarvestDate: "",
  maxHarvestDate: "",
  sortBy: "newest",
};

const SORT_OPTIONS: { value: MarketplaceFilterValues["sortBy"]; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "price_low", label: "Price ↑" },
  { value: "price_high", label: "Price ↓" },
  { value: "funding", label: "Most Funded" },
  { value: "harvest_date", label: "Soonest Harvest" },
];

const CROP_TYPES = ["", "wheat", "rice", "cotton", "sugarcane", "maize", "millet"];

interface MarketplaceFiltersProps {
  onChange: (filters: MarketplaceFilterValues) => void;
}

/**
 * Filter and sort controls for the marketplace browse view.
 * Emits onChange with all filter/sort values on any change.
 */
export default function MarketplaceFilters({ onChange }: MarketplaceFiltersProps) {
  const [filters, setFilters] = useState<MarketplaceFilterValues>(DEFAULT_FILTERS);

  const update = useCallback(
    (patch: Partial<MarketplaceFilterValues>) => {
      setFilters((prev) => {
        const next = { ...prev, ...patch };
        onChange(next);
        return next;
      });
    },
    [onChange],
  );

  return (
    <div className="space-y-3">
      {/* Filters row */}
      <div className="flex flex-wrap gap-2">
        {/* Crop type */}
        <select
          value={filters.cropType}
          onChange={(e) => update({ cropType: e.target.value })}
          className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-white"
          aria-label="Filter by crop type"
        >
          <option value="" className="bg-gray-900">All Crops</option>
          {CROP_TYPES.filter(Boolean).map((crop) => (
            <option key={crop} value={crop} className="bg-gray-900">
              {crop.charAt(0).toUpperCase() + crop.slice(1)}
            </option>
          ))}
        </select>

        {/* Price range */}
        <div className="flex items-center gap-1">
          <Input
            type="number"
            placeholder="Min price"
            value={filters.minPrice}
            onChange={(e) => update({ minPrice: e.target.value })}
            className="w-24 border-white/10 bg-white/5 text-white placeholder:text-gray-500"
            aria-label="Minimum token price"
            min={0}
            step={0.01}
          />
          <span className="text-gray-500 text-xs">–</span>
          <Input
            type="number"
            placeholder="Max price"
            value={filters.maxPrice}
            onChange={(e) => update({ maxPrice: e.target.value })}
            className="w-24 border-white/10 bg-white/5 text-white placeholder:text-gray-500"
            aria-label="Maximum token price"
            min={0}
            step={0.01}
          />
        </div>

        {/* Funding progress range */}
        <div className="flex items-center gap-1">
          <Input
            type="number"
            placeholder="Min %"
            value={filters.minFunding}
            onChange={(e) => update({ minFunding: e.target.value })}
            className="w-20 border-white/10 bg-white/5 text-white placeholder:text-gray-500"
            aria-label="Minimum funding progress"
            min={0}
            max={100}
          />
          <span className="text-gray-500 text-xs">–</span>
          <Input
            type="number"
            placeholder="Max %"
            value={filters.maxFunding}
            onChange={(e) => update({ maxFunding: e.target.value })}
            className="w-20 border-white/10 bg-white/5 text-white placeholder:text-gray-500"
            aria-label="Maximum funding progress"
            min={0}
            max={100}
          />
        </div>

        {/* Harvest date range */}
        <div className="flex items-center gap-1">
          <Input
            type="date"
            value={filters.minHarvestDate}
            onChange={(e) => update({ minHarvestDate: e.target.value })}
            className="border-white/10 bg-white/5 text-white"
            aria-label="Earliest harvest date"
          />
          <span className="text-gray-500 text-xs">–</span>
          <Input
            type="date"
            value={filters.maxHarvestDate}
            onChange={(e) => update({ maxHarvestDate: e.target.value })}
            className="border-white/10 bg-white/5 text-white"
            aria-label="Latest harvest date"
          />
        </div>
      </div>

      {/* Sort controls */}
      <div className="flex flex-wrap gap-1">
        {SORT_OPTIONS.map((opt) => (
          <Button
            key={opt.value}
            variant={filters.sortBy === opt.value ? "default" : "ghost"}
            size="xs"
            onClick={() => update({ sortBy: opt.value })}
            className={
              filters.sortBy === opt.value
                ? "bg-emerald/20 text-emerald border-emerald/30"
                : "text-gray-400 hover:text-white"
            }
          >
            {opt.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
