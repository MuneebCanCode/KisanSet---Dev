"use client";

import { motion } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useAgent } from "@/hooks/useAgent";
import type { AgentStatus } from "@/lib/types";

const STATUS_CONFIG: Record<string, { title: string; message: string; color: string; badgeClass: string }> = {
  pending_approval: {
    title: "Registration Under Review",
    message: "Your agent registration is being reviewed by the KisanSet team. You will be notified once approved.",
    color: "text-yellow-400",
    badgeClass: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  },
  suspended: {
    title: "Account Suspended",
    message: "Your agent account has been suspended. Please contact support for more information.",
    color: "text-red-400",
    badgeClass: "bg-red-500/20 text-red-400 border-red-500/30",
  },
  rejected: {
    title: "Registration Rejected",
    message: "Your agent registration has been rejected. Please contact support if you believe this is an error.",
    color: "text-red-400",
    badgeClass: "bg-red-500/20 text-red-400 border-red-500/30",
  },
};

export default function AgentStatusBanner() {
  const { agent, isLoading, error } = useAgent();

  if (isLoading) {
    return (
      <Card className="border-white/10 bg-white/5">
        <CardContent className="p-8 space-y-4">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="border-red-500/30 bg-red-500/10">
        <CardContent className="p-8">
          <p className="text-red-400">{error}</p>
        </CardContent>
      </Card>
    );
  }

  if (!agent) {
    return (
      <Card className="border-white/10 bg-white/5">
        <CardContent className="p-8">
          <p className="text-gray-400">No agent registration found. Please register first.</p>
        </CardContent>
      </Card>
    );
  }

  const status = agent.status as AgentStatus;
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.pending_approval;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
    >
      <Card className="border-white/10 bg-white/5 backdrop-blur-sm">
        <CardContent className="p-8 text-center space-y-4">
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
          >
            <Badge className={config.badgeClass}>
              {status.replace("_", " ").toUpperCase()}
            </Badge>
          </motion.div>

          <h2 className={`text-2xl font-bold ${config.color}`}>
            {config.title}
          </h2>

          <p className="text-gray-400 max-w-md mx-auto">
            {config.message}
          </p>

          {agent.full_name && (
            <p className="text-sm text-gray-500 pt-2">
              Registered as: <span className="text-gray-300">{agent.full_name}</span>
            </p>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}
