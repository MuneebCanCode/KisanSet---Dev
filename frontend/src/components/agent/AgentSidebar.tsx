"use client";

import { motion } from "framer-motion";
import type { Agent } from "@/lib/types";

export type AgentView = "farmers" | "onboard" | "commissions" | "farmer-detail";

interface AgentSidebarProps {
  agent: Agent;
  activeView: AgentView;
  onViewChange: (view: AgentView) => void;
}

const NAV_ITEMS: { view: AgentView; label: string; icon: string }[] = [
  { view: "farmers", label: "Farmers", icon: "👥" },
  { view: "onboard", label: "Onboard Farmer", icon: "➕" },
  { view: "commissions", label: "Commissions", icon: "💰" },
];

export default function AgentSidebar({ agent, activeView, onViewChange }: AgentSidebarProps) {
  return (
    <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-white/10 bg-[#0A0F0D]">
      {/* Logo */}
      <div className="flex h-16 items-center px-6 border-b border-white/10">
        <h1 className="text-lg font-bold text-white">
          Kisan<span className="text-emerald-400">Set</span>
          <span className="text-xs text-purple-400 ml-2">Agent</span>
        </h1>
      </div>

      {/* Agent Info */}
      <div className="px-4 py-4 border-b border-white/10">
        <p className="text-sm font-medium text-white truncate">{agent.full_name}</p>
        <p className="text-xs text-gray-500 truncate">{agent.location_area}</p>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.view;
          return (
            <motion.button
              key={item.view}
              onClick={() => onViewChange(item.view)}
              whileHover={{ x: 4 }}
              whileTap={{ scale: 0.98 }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <span className="text-base">{item.icon}</span>
              {item.label}
            </motion.button>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="px-4 py-4 border-t border-white/10">
        <p className="text-xs text-gray-600">Agent ID: {agent.id.slice(0, 8)}...</p>
      </div>
    </aside>
  );
}
