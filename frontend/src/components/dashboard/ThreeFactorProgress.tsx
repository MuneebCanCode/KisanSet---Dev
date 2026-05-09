"use client";

import { motion } from "framer-motion";
import type { VerificationSession } from "@/lib/types";

type CheckState = "waiting" | "in-progress" | "pass" | "fail";

interface CheckIndicator {
  label: string;
  state: CheckState;
}

interface ThreeFactorProgressProps {
  session: VerificationSession;
}

/**
 * Desktop variant of the three-factor progress display.
 * Shows animated status indicators for AI Vision, Geo-Fence, and Liveness checks,
 * driven by Supabase Realtime updates on the session.
 */
export default function ThreeFactorProgress({
  session,
}: ThreeFactorProgressProps) {
  const checks = deriveCheckStates(session);

  return (
    <motion.div
      className="space-y-3"
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: { staggerChildren: 0.1 },
        },
      }}
    >
      <h3 className="text-sm font-medium text-gray-300">
        Three-Factor Verification
      </h3>
      {checks.map((check) => (
        <motion.div
          key={check.label}
          variants={{
            hidden: { opacity: 0, scale: 0.95 },
            visible: { opacity: 1, scale: 1 },
          }}
          transition={{ duration: 0.3 }}
          className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/5 px-4 py-3"
        >
          <StatusDot state={check.state} />
          <span className="text-sm text-gray-200">{check.label}</span>
          <span className="ml-auto text-xs text-gray-500">
            {stateLabel(check.state)}
          </span>
        </motion.div>
      ))}
    </motion.div>
  );
}

function StatusDot({ state }: { state: CheckState }) {
  const baseClasses = "h-3 w-3 rounded-full";

  switch (state) {
    case "waiting":
      return <span className={`${baseClasses} bg-gray-500`} />;
    case "in-progress":
      return (
        <motion.span
          className={`${baseClasses} bg-yellow-400`}
          animate={{ scale: [1, 1.3, 1] }}
          transition={{ repeat: Infinity, duration: 1.2, ease: "easeInOut" }}
        />
      );
    case "pass":
      return (
        <motion.span
          className={`${baseClasses} bg-emerald`}
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 20 }}
        />
      );
    case "fail":
      return (
        <motion.span
          className={`${baseClasses} bg-red-500`}
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 20 }}
        />
      );
  }
}

function stateLabel(state: CheckState): string {
  switch (state) {
    case "waiting":
      return "Waiting";
    case "in-progress":
      return "In Progress";
    case "pass":
      return "Passed";
    case "fail":
      return "Failed";
  }
}

/**
 * Derive the state of each check from the session's result fields.
 *
 * - If the session is still pending/mobile_connected, all checks are "waiting".
 * - If the session is "verifying", checks without results are "in-progress".
 * - If a result exists, it's either "pass" or "fail" based on the result data.
 */
function deriveCheckStates(session: VerificationSession): CheckIndicator[] {
  const isVerifying =
    session.status === "verifying" ||
    session.status === "complete" ||
    session.status === "cnft_failed" ||
    session.status === "failed";

  function getAiState(): CheckState {
    if (session.ai_result) {
      return session.ai_result.confidence >= 0.7 ? "pass" : "fail";
    }
    return isVerifying ? "in-progress" : "waiting";
  }

  function getGeoState(): CheckState {
    if (session.geo_result) {
      return session.geo_result.status === "pass" ? "pass" : "fail";
    }
    return isVerifying ? "in-progress" : "waiting";
  }

  function getLivenessState(): CheckState {
    if (session.liveness_result) {
      return session.liveness_result.status === "pass" ? "pass" : "fail";
    }
    return isVerifying ? "in-progress" : "waiting";
  }

  return [
    { label: "AI Vision", state: getAiState() },
    { label: "Geo-Fence", state: getGeoState() },
    { label: "Liveness", state: getLivenessState() },
  ];
}
