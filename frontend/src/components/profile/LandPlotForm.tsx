"use client";

import { useState } from "react";
import { z } from "zod";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { LandPlot } from "@/lib/types";

const landPlotSchema = z.object({
  center_lat: z
    .number({ invalid_type_error: "Latitude must be a number" })
    .min(-90, "Latitude must be between -90 and 90")
    .max(90, "Latitude must be between -90 and 90"),
  center_lng: z
    .number({ invalid_type_error: "Longitude must be a number" })
    .min(-180, "Longitude must be between -180 and 180")
    .max(180, "Longitude must be between -180 and 180"),
  radius_m: z
    .number({ invalid_type_error: "Radius must be a number" })
    .positive("Radius must be a positive number"),
  crop_type: z.string().min(1, "Crop type is required"),
});

type LandPlotInput = z.infer<typeof landPlotSchema>;

interface LandPlotFormProps {
  plots: LandPlot[];
  onPlotsChange: (plots: LandPlot[]) => void;
}

interface FieldErrors {
  center_lat?: string;
  center_lng?: string;
  radius_m?: string;
  crop_type?: string;
}

export default function LandPlotForm({ plots, onPlotsChange }: LandPlotFormProps) {
  const [draft, setDraft] = useState<{
    center_lat: string;
    center_lng: string;
    radius_m: string;
    crop_type: string;
  }>({
    center_lat: "",
    center_lng: "",
    radius_m: "",
    crop_type: "",
  });
  const [errors, setErrors] = useState<FieldErrors>({});

  function handleAdd() {
    const parsed: LandPlotInput | null = (() => {
      const result = landPlotSchema.safeParse({
        center_lat: draft.center_lat === "" ? undefined : Number(draft.center_lat),
        center_lng: draft.center_lng === "" ? undefined : Number(draft.center_lng),
        radius_m: draft.radius_m === "" ? undefined : Number(draft.radius_m),
        crop_type: draft.crop_type,
      });

      if (!result.success) {
        const fieldErrors: FieldErrors = {};
        for (const issue of result.error.issues) {
          const field = issue.path[0] as keyof FieldErrors;
          if (!fieldErrors[field]) {
            fieldErrors[field] = issue.message;
          }
        }
        setErrors(fieldErrors);
        return null;
      }

      setErrors({});
      return result.data;
    })();

    if (!parsed) return;

    const newPlot: LandPlot = {
      id: crypto.randomUUID(),
      center_lat: parsed.center_lat,
      center_lng: parsed.center_lng,
      radius_m: parsed.radius_m,
      crop_type: parsed.crop_type,
    };

    onPlotsChange([...plots, newPlot]);
    setDraft({ center_lat: "", center_lng: "", radius_m: "", crop_type: "" });
  }

  function handleRemove(id: string) {
    onPlotsChange(plots.filter((p) => p.id !== id));
  }

  return (
    <div className="space-y-4">
      <Label className="text-sm font-medium text-gray-300">Land Plots</Label>

      {/* Existing plots */}
      {plots.length > 0 && (
        <div className="space-y-2">
          {plots.map((plot, index) => (
            <div
              key={plot.id}
              className="flex items-center justify-between rounded-lg border border-white/10 bg-white/5 px-4 py-3"
            >
              <div className="text-sm text-gray-300">
                <span className="font-medium text-emerald">Plot {index + 1}:</span>{" "}
                {plot.crop_type} — ({plot.center_lat.toFixed(4)}, {plot.center_lng.toFixed(4)}), {plot.radius_m}m
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleRemove(plot.id)}
                className="text-red-400 hover:text-red-300 hover:bg-red-400/10"
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Add new plot form */}
      <div className="rounded-lg border border-white/10 bg-white/5 p-4 space-y-3">
        <p className="text-sm font-medium text-gray-400">Add a land plot</p>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="center_lat" className="text-xs text-gray-400">
              Center Latitude (-90 to 90)
            </Label>
            <Input
              id="center_lat"
              type="number"
              step="any"
              placeholder="e.g. 31.5204"
              value={draft.center_lat}
              onChange={(e) => setDraft((d) => ({ ...d, center_lat: e.target.value }))}
              className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
            />
            {errors.center_lat && (
              <p className="text-xs text-red-400">{errors.center_lat}</p>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="center_lng" className="text-xs text-gray-400">
              Center Longitude (-180 to 180)
            </Label>
            <Input
              id="center_lng"
              type="number"
              step="any"
              placeholder="e.g. 74.3587"
              value={draft.center_lng}
              onChange={(e) => setDraft((d) => ({ ...d, center_lng: e.target.value }))}
              className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
            />
            {errors.center_lng && (
              <p className="text-xs text-red-400">{errors.center_lng}</p>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="radius_m" className="text-xs text-gray-400">
              Radius (meters)
            </Label>
            <Input
              id="radius_m"
              type="number"
              step="any"
              placeholder="e.g. 500"
              value={draft.radius_m}
              onChange={(e) => setDraft((d) => ({ ...d, radius_m: e.target.value }))}
              className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
            />
            {errors.radius_m && (
              <p className="text-xs text-red-400">{errors.radius_m}</p>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="crop_type" className="text-xs text-gray-400">
              Crop Type
            </Label>
            <Input
              id="crop_type"
              type="text"
              placeholder="e.g. Wheat"
              value={draft.crop_type}
              onChange={(e) => setDraft((d) => ({ ...d, crop_type: e.target.value }))}
              className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
            />
            {errors.crop_type && (
              <p className="text-xs text-red-400">{errors.crop_type}</p>
            )}
          </div>
        </div>
        <Button
          type="button"
          onClick={handleAdd}
          variant="outline"
          className="w-full border-emerald/30 text-emerald hover:bg-emerald/10"
        >
          + Add Plot
        </Button>
      </div>
    </div>
  );
}
