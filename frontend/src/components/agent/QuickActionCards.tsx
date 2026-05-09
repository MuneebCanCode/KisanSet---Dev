"use client";

import { motion } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import type { AgentView } from "./AgentSidebar";

interface QuickActionCardsProps {
  onNavigate: (view: AgentView) => void;
}

const ACTIONS = [
  {
    view: "onboard" as AgentView,
    title: "Onboard Farmer",
    description: "Register a new farmer and create their profile",
    icon: "🌾",
    color: "from-emerald-500/20 to-emerald-600/5 border-emerald-500/20",
  },
  {
    view: "farmers" as AgentView,
    title: "Run Verification",
    description: "Start identity verification for a mapped farmer",
    icon: "🔍",
    color: "from-purple-500/20 to-purple-600/5 border-purple-500/20",
  },
  {
    view: "farmers" as AgentView,
    title: "Create Offering",
    description: "Create a harvest tokenization offering",
    icon: "📦",
    color: "from-blue-500/20 to-blue-600/5 border-blue-500/20",
  },
];

export default function QuickActionCards({ onNavigate }: QuickActionCardsProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {ACTIONS.map((action, i) => (
        <motion.div
          key={action.title}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.1, duration: 0.3 }}
        >
          <Card
            className={`cursor-pointer border bg-linear-to-br ${action.color} hover:scale-[1.02] transition-transform`}
            onClick={() => onNavigate(action.view)}
          >
            <CardContent className="p-5">
              <div className="text-2xl mb-2">{action.icon}</div>
              <h3 className="text-sm font-semibold text-white">{action.title}</h3>
              <p className="text-xs text-gray-400 mt-1">{action.description}</p>
            </CardContent>
          </Card>
        </motion.div>
      ))}
    </div>
  );
}
