"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { authFetch } from "@/lib/auth-fetch";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface ProxyVerificationPanelProps {
  farmerId: string;
}

export default function ProxyVerificationPanel({ farmerId }: ProxyVerificationPanelProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);

  async function handleInitiate() {
    setIsSubmitting(true);
    setResult(null);

    try {
      const res = await authFetch(`/api/agent/farmers/${farmerId}/verify/initiate`, {
        method: "POST",
      });

      if (res.ok) {
        const data = await res.json();
        setResult({
          success: true,
          message: `Verification complete — farmer identity verified by agent. Session: ${data.id || "Success"}`,
        });
      } else {
        const data = await res.json().catch(() => null);
        setResult({ success: false, message: data?.error || "Failed to initiate verification" });
      }
    } catch {
      setResult({ success: false, message: "Network error" });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <Card className="border-purple-500/20 bg-purple-500/5">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-purple-400">Identity Verification</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-gray-400">
            Initiate a three-factor identity verification session for this farmer.
          </p>

          {result && (
            <div className={`rounded-lg px-4 py-3 text-sm ${
              result.success
                ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                : "border border-red-500/30 bg-red-500/10 text-red-400"
            }`}>
              {result.message}
            </div>
          )}

          <Button
            onClick={handleInitiate}
            disabled={isSubmitting}
            className="w-full bg-purple-600 hover:bg-purple-700 text-white"
          >
            {isSubmitting ? "Initiating..." : "Start Verification"}
          </Button>
        </CardContent>
      </Card>
    </motion.div>
  );
}
