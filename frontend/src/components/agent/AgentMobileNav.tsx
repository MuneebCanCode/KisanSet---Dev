"use client";

import { motion } from "framer-motion";
import type { AgentView } from "./AgentSidebar";

interface AgentMobileNavProps {
  activeView: AgentView;
  onViewChange: (view: AgentView) => void;
}

const NAV_ITEMS: { view: AgentView; label: string; icon: string }[] = [
  { view: "farmers", label: "Farmers", icon: "👥" },
  { view: "onboard", label: "Onboard", icon: "➕" },
  { view: "commissions", label: "Earnings", icon: "💰" },
];

export default function AgentMobileNav({ activeView, onViewChange }: AgentMobileNavProps) {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 lg:hidden border-t border-white/10 bg-[#0A0F0D]/95 backdrop-blur-md">
      <div className="flex items-center justify-around h-16">
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.view;
          return (
            <motion.button
              key={item.view}
              onClick={() => onViewChange(item.view)}
              whileTap={{ scale: 0.9 }}
              className={`flex flex-col items-center gap-0.5 px-4 py-2 rounded-lg transition-colors ${
                isActive ? "text-emerald-400" : "text-gray-500"
              }`}
            >
              <span className="text-lg">{item.icon}</span>
              <span className="text-[10px] font-medium">{item.label}</span>
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
}
