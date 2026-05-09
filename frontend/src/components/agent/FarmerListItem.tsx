"use client";

import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import type { FarmerWithStats } from "@/lib/types";

interface FarmerListItemProps {
  farmer: FarmerWithStats;
  onSelect: (farmerId: string) => void;
}

export default function FarmerListItem({ farmer, onSelect }: FarmerListItemProps) {
  return (
    <motion.button
      onClick={() => onSelect(farmer.id)}
      whileHover={{ x: 4 }}
      whileTap={{ scale: 0.98 }}
      className="w-full flex items-center justify-between px-4 py-3 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 transition-colors text-left"
    >
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-white truncate">{farmer.full_name || "Unnamed"}</p>
        <p className="text-xs text-gray-500 mt-0.5">{farmer.phone_number || "No phone"}</p>
      </div>

      <div className="flex items-center gap-2 ml-3">
        {farmer.verification_count > 0 && (
          <span className="text-xs text-purple-400">
            {farmer.verification_count} ✓
          </span>
        )}
        <Badge
          className={
            farmer.profile_complete
              ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
              : "bg-yellow-500/20 text-yellow-400 border-yellow-500/30"
          }
        >
          {farmer.profile_complete ? "Complete" : "Incomplete"}
        </Badge>
      </div>
    </motion.button>
  );
}
