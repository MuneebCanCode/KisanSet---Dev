"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { authFetch } from "@/lib/auth-fetch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface ProxyInsurancePanelProps {
  farmerId: string;
}

export default function ProxyInsurancePanel({ farmerId }: ProxyInsurancePanelProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);
  const [form, setForm] = useState({
    loanId: "",
    landPlotIndex: "0",
    coverageType: "drought",
    coverageDays: "30",
    payoutAmountUsdc: "100",
    premiumAmountUsdc: "5",
  });

  async function handleSubmit() {
    setIsSubmitting(true);
    setResult(null);

    try {
      const body = {
        ...(form.loanId ? { loanId: form.loanId } : {}),
        landPlotIndex: Number(form.landPlotIndex),
        coverageType: form.coverageType,
        coverageDays: Number(form.coverageDays),
        payoutAmountUsdc: Number(form.payoutAmountUsdc),
        premiumAmountUsdc: Number(form.premiumAmountUsdc),
        idempotencyKey: crypto.randomUUID(),
      };

      const res = await authFetch(`/api/agent/farmers/${farmerId}/insurance/purchase`, {
        method: "POST",
        body: JSON.stringify(body),
      });

      if (res.ok) {
        setResult({ success: true, message: "Insurance policy purchased successfully" });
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
      <Card className="border-blue-500/20 bg-blue-500/5">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-blue-400">Insurance Purchase</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs text-gray-400">Coverage Type</Label>
              <select
                value={form.coverageType}
                onChange={(e) => setForm((f) => ({ ...f, coverageType: e.target.value }))}
                className="w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-white"
              >
                <option value="drought" className="bg-[#0A0F0D]">Drought</option>
                <option value="flood" className="bg-[#0A0F0D]">Flood</option>
                <option value="both" className="bg-[#0A0F0D]">Both</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-gray-400">Duration (days)</Label>
              <select
                value={form.coverageDays}
                onChange={(e) => setForm((f) => ({ ...f, coverageDays: e.target.value }))}
                className="w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-white"
              >
                <option value="30" className="bg-[#0A0F0D]">30 days</option>
                <option value="60" className="bg-[#0A0F0D]">60 days</option>
                <option value="90" className="bg-[#0A0F0D]">90 days</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-gray-400">Payout (USDC)</Label>
              <Input
                type="number"
                value={form.payoutAmountUsdc}
                onChange={(e) => setForm((f) => ({ ...f, payoutAmountUsdc: e.target.value }))}
                min={10}
                max={500}
                className="bg-white/5 border-white/10 text-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-gray-400">Premium (USDC)</Label>
              <Input
                type="number"
                value={form.premiumAmountUsdc}
                onChange={(e) => setForm((f) => ({ ...f, premiumAmountUsdc: e.target.value }))}
                min={0.5}
                max={50}
                step={0.5}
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
              <Label className="text-xs text-gray-400">Loan ID (optional)</Label>
              <Input
                value={form.loanId}
                onChange={(e) => setForm((f) => ({ ...f, loanId: e.target.value }))}
                placeholder="UUID"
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
            className="w-full bg-blue-600 hover:bg-blue-700 text-white"
          >
            {isSubmitting ? "Purchasing..." : "Purchase Insurance"}
          </Button>
        </CardContent>
      </Card>
    </motion.div>
  );
}
