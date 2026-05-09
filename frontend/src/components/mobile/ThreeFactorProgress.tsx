"use client";

import { motion } from "framer-motion";

export type CheckState = "waiting" | "in-progress" | "pass" | "fail";

interface CheckStates {
  ai: CheckState;
  geo: CheckState;
  liveness: CheckState;
}

interface ThreeFactorProgressProps {
  checkStates: CheckStates;
}

const checkLabels: Record<keyof CheckStates, string> = {
  ai: "AI Vision",
  geo: "Geo-Fence",
  liveness: "Liveness",
};

const checkOrder: (keyof CheckStates)[] = ["ai", "geo", "liveness"];

/**
 * Mobile variant of the three-factor progress display.
 * Shows animated state transitions for each check (AI Vision, Geo-Fence, Liveness),
 * driven by local verification state. Uses a vertical stack layout optimized for mobile.
 */
export default function ThreeFactorProgress({
  checkStates,
}: ThreeFactorProgressProps) {
  return (
    <motion.div
      className="flex w-full flex-col gap-3"
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: { staggerChildren: 0.15 },
        },
      }}
    >
      <h3 className="text-center text-sm font-medium text-gray-300">
        Three-Factor Verification
      </h3>
      {checkOrder.map((key) => (
        <motion.div
          key={key}
          variants={{
            hidden: { opacity: 0, y: 10 },
            visible: { opacity: 1, y: 0 },
          }}
          transition={{ duration: 0.3 }}
          className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/5 px-4 py-3"
        >
          <StatusIcon state={checkStates[key]} />
          <span className="flex-1 text-sm text-gray-200">
            {checkLabels[key]}
          </span>
          <span className="text-xs text-gray-500">
            {stateLabel(checkStates[key])}
          </span>
        </motion.div>
      ))}
    </motion.div>
  );
}

function StatusIcon({ state }: { state: CheckState }) {
  const baseClasses = "h-3 w-3 rounded-full flex-shrink-0";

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
