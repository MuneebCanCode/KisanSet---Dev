"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { authFetch } from "@/lib/auth-fetch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { LandPlot } from "@/lib/types";
import LandPlotForm from "@/components/profile/LandPlotForm";

interface FarmerOnboardFormProps {
  onSuccess: () => void;
}

interface FormErrors {
  full_name?: string;
  phone_number?: string;
  cnic_number?: string;
  land_plots?: string;
  api?: string;
}

export default function FarmerOnboardForm({ onSuccess }: FarmerOnboardFormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [form, setForm] = useState({
    full_name: "",
    phone_number: "",
    cnic_number: "",
  });
  const [landPlots, setLandPlots] = useState<LandPlot[]>([]);

  function validate(): boolean {
    const newErrors: FormErrors = {};

    if (!form.full_name.trim()) {
      newErrors.full_name = "Full name is required";
    }

    if (!/^03\d{9}$/.test(form.phone_number)) {
      newErrors.phone_number = "Must be a valid Pakistani mobile number (03XXXXXXXXX)";
    }

    if (form.cnic_number && !/^\d{13}$/.test(form.cnic_number)) {
      newErrors.cnic_number = "CNIC must be exactly 13 digits";
    }

    if (landPlots.length === 0) {
      newErrors.land_plots = "At least one land plot is required";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);
    setErrors({});

    try {
      const body = {
        full_name: form.full_name,
        phone_number: form.phone_number,
        ...(form.cnic_number ? { cnic_number: form.cnic_number } : {}),
        land_plots: landPlots.map((p) => ({
          id: p.id,
          center_lat: p.center_lat,
          center_lng: p.center_lng,
          radius_m: p.radius_m,
          crop_type: p.crop_type,
        })),
      };

      const res = await authFetch("/api/agent/farmers/onboard", {
        method: "POST",
        body: JSON.stringify(body),
      });

      if (res.ok) {
        onSuccess();
      } else {
        const data = await res.json().catch(() => null);
        setErrors({ api: data?.error || `Onboarding failed (${res.status})` });
      }
    } catch {
      setErrors({ api: "Network error. Please try again." });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <Card className="border-white/10 bg-white/5">
        <CardHeader>
          <CardTitle className="text-xl text-white">
            Onboard <span className="text-emerald-400">New Farmer</span>
          </CardTitle>
          <p className="text-sm text-gray-400">
            Register a farmer and create their profile with land plot information.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            {errors.api && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
                {errors.api}
              </div>
            )}

            {/* Full Name */}
            <div className="space-y-2">
              <Label htmlFor="farmer_name" className="text-gray-300">Full Name</Label>
              <Input
                id="farmer_name"
                value={form.full_name}
                onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                placeholder="e.g. Muhammad Aslam"
                className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
              />
              {errors.full_name && <p className="text-xs text-red-400">{errors.full_name}</p>}
            </div>

            {/* Phone Number */}
            <div className="space-y-2">
              <Label htmlFor="farmer_phone" className="text-gray-300">Phone Number</Label>
              <Input
                id="farmer_phone"
                value={form.phone_number}
                onChange={(e) => setForm((f) => ({ ...f, phone_number: e.target.value }))}
                placeholder="03001234567"
                className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
              />
              {errors.phone_number && <p className="text-xs text-red-400">{errors.phone_number}</p>}
            </div>

            {/* CNIC (optional) */}
            <div className="space-y-2">
              <Label htmlFor="farmer_cnic" className="text-gray-300">
                CNIC Number <span className="text-gray-500">(optional)</span>
              </Label>
              <Input
                id="farmer_cnic"
                value={form.cnic_number}
                onChange={(e) => setForm((f) => ({ ...f, cnic_number: e.target.value }))}
                placeholder="3520112345678"
                maxLength={13}
                className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
              />
              {errors.cnic_number && <p className="text-xs text-red-400">{errors.cnic_number}</p>}
            </div>

            {/* Land Plots */}
            <div className="space-y-2">
              <LandPlotForm plots={landPlots} onPlotsChange={setLandPlots} />
              {errors.land_plots && <p className="text-xs text-red-400">{errors.land_plots}</p>}
            </div>

            <Button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
            >
              {isSubmitting ? "Onboarding..." : "Onboard Farmer"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </motion.div>
  );
}
