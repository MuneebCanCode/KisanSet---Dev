"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { authFetch } from "@/lib/auth-fetch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface ProxyHarvestPanelProps {
  farmerId: string;
}

export default function ProxyHarvestPanel({ farmerId }: ProxyHarvestPanelProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);
  const [form, setForm] = useState({
    landPlotIndex: "0",
    expectedYieldKg: "1000",
    estimatedPricePerKgUsdc: "0.5",
    tokenizationPercentage: "20",
    totalTokenSupply: "100",
    expectedHarvestDate: "",
    platformFeeBps: "200",
  });

  async function handleSubmit() {
    setIsSubmitting(true);
    setResult(null);

    try {
      const body = {
        landPlotIndex: Number(form.landPlotIndex),
        expectedYieldKg: Number(form.expectedYieldKg),
        estimatedPricePerKgUsdc: Number(form.estimatedPricePerKgUsdc),
        tokenizationPercentage: Number(form.tokenizationPercentage),
        totalTokenSupply: Number(form.totalTokenSupply),
        expectedHarvestDate: form.expectedHarvestDate,
        platformFeeBps: Number(form.platformFeeBps),
      };

      const res = await authFetch(`/api/agent/farmers/${farmerId}/harvest/create`, {
        method: "POST",
        body: JSON.stringify(body),
      });

      if (res.ok) {
        setResult({ success: true, message: "Harvest offering created successfully" });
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
      <Card className="border-yellow-500/20 bg-yellow-500/5">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-yellow-400">Create Harvest Offering</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs text-gray-400">Expected Yield (kg)</Label>
              <Input
                type="number"
                value={form.expectedYieldKg}
                onChange={(e) => setForm((f) => ({ ...f, expectedYieldKg: e.target.value }))}
                min={10}
                max={100000}
                className="bg-white/5 border-white/10 text-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-gray-400">Price/kg (USDC)</Label>
              <Input
                type="number"
                value={form.estimatedPricePerKgUsdc}
                onChange={(e) => setForm((f) => ({ ...f, estimatedPricePerKgUsdc: e.target.value }))}
                min={0.01}
                max={100}
                step={0.01}
                className="bg-white/5 border-white/10 text-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-gray-400">Tokenization %</Label>
              <Input
                type="number"
                value={form.tokenizationPercentage}
                onChange={(e) => setForm((f) => ({ ...f, tokenizationPercentage: e.target.value }))}
                min={1}
                max={50}
                className="bg-white/5 border-white/10 text-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-gray-400">Total Token Supply</Label>
              <Input
                type="number"
                value={form.totalTokenSupply}
                onChange={(e) => setForm((f) => ({ ...f, totalTokenSupply: e.target.value }))}
                min={10}
                max={100000}
                className="bg-white/5 border-white/10 text-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-gray-400">Land Plot Index</Label>
              <Input
                type="number"
                value={form.landPlotIndex}
                onChange={(e) => setForm((f) => ({ ...f, landPlotIndex: e.target.value }))}
                min={0}
                className="bg-white/5 border-white/10 text-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-gray-400">Platform Fee (bps)</Label>
              <Input
                type="number"
                value={form.platformFeeBps}
                onChange={(e) => setForm((f) => ({ ...f, platformFeeBps: e.target.value }))}
                min={0}
                max={1000}
                className="bg-white/5 border-white/10 text-white"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs text-gray-400">Expected Harvest Date</Label>
            <Input
              type="date"
              value={form.expectedHarvestDate}
              onChange={(e) => setForm((f) => ({ ...f, expectedHarvestDate: e.target.value }))}
              className="bg-white/5 border-white/10 text-white"
            />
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
            className="w-full bg-yellow-600 hover:bg-yellow-700 text-white"
          >
            {isSubmitting ? "Creating..." : "Create Offering"}
          </Button>
        </CardContent>
      </Card>
    </motion.div>
  );
}
