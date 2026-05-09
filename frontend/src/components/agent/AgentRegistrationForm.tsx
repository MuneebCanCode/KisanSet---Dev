"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { authFetch } from "@/lib/auth-fetch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const AGENT_TYPES = [
  { value: "shop_owner", label: "Shop Owner" },
  { value: "field_officer", label: "Field Officer" },
  { value: "arhti", label: "Arhti" },
  { value: "educated_villager", label: "Educated Villager" },
  { value: "other", label: "Other" },
] as const;

interface FormErrors {
  full_name?: string;
  phone_number?: string;
  cnic_number?: string;
  location_area?: string;
  agent_type?: string;
  api?: string;
}

export default function AgentRegistrationForm() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [form, setForm] = useState({
    full_name: "",
    phone_number: "",
    cnic_number: "",
    location_area: "",
    agent_type: "",
  });

  function validate(): boolean {
    const newErrors: FormErrors = {};

    if (!form.full_name.trim()) {
      newErrors.full_name = "Full name is required";
    }

    if (!/^03\d{9}$/.test(form.phone_number)) {
      newErrors.phone_number = "Must be a valid Pakistani mobile number (03XXXXXXXXX)";
    }

    if (!/^\d{13}$/.test(form.cnic_number)) {
      newErrors.cnic_number = "CNIC must be exactly 13 digits";
    }

    if (!form.location_area.trim()) {
      newErrors.location_area = "Location/area is required";
    }

    if (!form.agent_type) {
      newErrors.agent_type = "Please select an agent type";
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
      const res = await authFetch("/api/agent/register", {
        method: "POST",
        body: JSON.stringify(form),
      });

      if (res.ok) {
        router.push("/agent/dashboard");
      } else {
        const data = await res.json().catch(() => null);
        setErrors({
          api: data?.error || `Registration failed (${res.status})`,
        });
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
      transition={{ duration: 0.4 }}
    >
      <Card className="border-white/10 bg-white/5 backdrop-blur-sm">
        <CardHeader>
          <CardTitle className="text-2xl text-white">
            Agent <span className="text-emerald-400">Registration</span>
          </CardTitle>
          <p className="text-sm text-gray-400">
            Register as a KisanSet agent to help farmers access financial services.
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
              <Label htmlFor="full_name" className="text-gray-300">Full Name</Label>
              <Input
                id="full_name"
                value={form.full_name}
                onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                placeholder="e.g. Ali Khan"
                className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
              />
              {errors.full_name && <p className="text-xs text-red-400">{errors.full_name}</p>}
            </div>

            {/* Phone Number */}
            <div className="space-y-2">
              <Label htmlFor="phone_number" className="text-gray-300">Phone Number</Label>
              <Input
                id="phone_number"
                value={form.phone_number}
                onChange={(e) => setForm((f) => ({ ...f, phone_number: e.target.value }))}
                placeholder="03001234567"
                className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
              />
              {errors.phone_number && <p className="text-xs text-red-400">{errors.phone_number}</p>}
            </div>

            {/* CNIC */}
            <div className="space-y-2">
              <Label htmlFor="cnic_number" className="text-gray-300">CNIC Number</Label>
              <Input
                id="cnic_number"
                value={form.cnic_number}
                onChange={(e) => setForm((f) => ({ ...f, cnic_number: e.target.value }))}
                placeholder="3520112345678"
                maxLength={13}
                className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
              />
              {errors.cnic_number && <p className="text-xs text-red-400">{errors.cnic_number}</p>}
            </div>

            {/* Location */}
            <div className="space-y-2">
              <Label htmlFor="location_area" className="text-gray-300">Location / Area</Label>
              <Input
                id="location_area"
                value={form.location_area}
                onChange={(e) => setForm((f) => ({ ...f, location_area: e.target.value }))}
                placeholder="e.g. Lahore, Punjab"
                className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
              />
              {errors.location_area && <p className="text-xs text-red-400">{errors.location_area}</p>}
            </div>

            {/* Agent Type */}
            <div className="space-y-2">
              <Label htmlFor="agent_type" className="text-gray-300">Agent Type</Label>
              <select
                id="agent_type"
                value={form.agent_type}
                onChange={(e) => setForm((f) => ({ ...f, agent_type: e.target.value }))}
                className="w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
              >
                <option value="" className="bg-[#0A0F0D]">Select type...</option>
                {AGENT_TYPES.map((t) => (
                  <option key={t.value} value={t.value} className="bg-[#0A0F0D]">
                    {t.label}
                  </option>
                ))}
              </select>
              {errors.agent_type && <p className="text-xs text-red-400">{errors.agent_type}</p>}
            </div>

            <Button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
            >
              {isSubmitting ? "Registering..." : "Register as Agent"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </motion.div>
  );
}
