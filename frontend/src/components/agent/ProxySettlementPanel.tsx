"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { authFetch } from "@/lib/auth-fetch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface ProxySettlementPanelProps {
  farmerId: string;
}

export default function ProxySettlementPanel({ farmerId }: ProxySettlementPanelProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);
  const [form, setForm] = useState({
    offeringId: "",
    actualYieldSoldKg: "",
    actualPricePerKgUsdc: "",
    proofOfSale: "",
  });

  async function handleSubmit() {
    if (!form.offeringId.trim()) {
      setResult({ success: false, message: "Offering ID is required" });
      return;
    }

    setIsSubmitting(true);
    setResult(null);

    try {
      const body = {
        offeringId: form.offeringId,
        actualYieldSoldKg: Number(form.actualYieldSoldKg),
        actualPricePerKgUsdc: Number(form.actualPricePerKgUsdc),
        ...(form.proofOfSale ? { proofOfSale: form.proofOfSale } : {}),
      };

      const res = await authFetch(`/api/agent/farmers/${farmerId}/harvest/settle`, {
        method: "POST",
        body: JSON.stringify(body),
      });

      if (res.ok) {
        setResult({ success: true, message: "Settlement submitted successfully" });
      } else {
        const data = await res.json().catch(() => null);
        setResult({ success: false, message: data?.error || `Failed (${res.status})` });
      }
    } catch {
      setResult({ success: false, message: "Network error" });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <Card className="border-orange-500/20 bg-orange-500/5">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-orange-400">Harvest Settlement</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs text-gray-400">Offering ID</Label>
              <Input
                value={form.offeringId}
                onChange={(e) => setForm((f) => ({ ...f, offeringId: e.target.value }))}
                placeholder="UUID of the harvest offering"
                className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs text-gray-400">Actual Yield Sold (kg)</Label>
                <Input
                  type="number"
                  value={form.actualYieldSoldKg}
                  onChange={(e) => setForm((f) => ({ ...f, actualYieldSoldKg: e.target.value }))}
                  min={0}
                  className="bg-white/5 border-white/10 text-white"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-gray-400">Actual Price/kg (USDC)</Label>
                <Input
                  type="number"
                  value={form.actualPricePerKgUsdc}
                  onChange={(e) => setForm((f) => ({ ...f, actualPricePerKgUsdc: e.target.value }))}
                  min={0}
                  step={0.01}
                  className="bg-white/5 border-white/10 text-white"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-gray-400">Proof of Sale (optional)</Label>
              <Input
                value={form.proofOfSale}
                onChange={(e) => setForm((f) => ({ ...f, proofOfSale: e.target.value }))}
                placeholder="URL or reference to proof document"
                className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
              />
            </div>
          </div>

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
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="w-full bg-orange-600 hover:bg-orange-700 text-white"
          >
            {isSubmitting ? "Settling..." : "Submit Settlement"}
          </Button>
        </CardContent>
      </Card>
    </motion.div>
  );
}
