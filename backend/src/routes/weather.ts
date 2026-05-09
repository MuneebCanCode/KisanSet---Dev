/**
 * Weather fetch cron endpoint.
 *
 * Requirements: 4.9, 10.9
 */

import { Router } from "express";
import { requireCronSecret } from "../lib/cron-auth.js";
import { validateEnv } from "../lib/env.js";
import { createServiceRoleClient } from "../lib/supabase.js";
import { insuranceLogger } from "../lib/insurance-logger.js";
import { fetchWeatherForActiveRegions } from "../services/weather-oracle.js";

const router = Router();

// ─── POST /api/weather/fetch ─────────────────────────────────────────────────

router.post("/weather/fetch", requireCronSecret, async (_req, res) => {
  try {
    validateEnv();
  } catch {
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const serviceClient = createServiceRoleClient();

  try {
    // Query active weather regions — regions referenced by policies with
    // status IN ('pending', 'active') to ensure data collection begins
    // at policy creation, not activation.
    const { data: policies, error: queryError } = await serviceClient
      .from("insurance_policies")
      .select("weather_region_id")
      .in("status", ["pending", "active"]);

    if (queryError) {
      throw new Error(`Failed to query active policies: ${queryError.message}`);
    }

    // Collect unique region IDs (filter out nulls)
    const regionIds = [
      ...new Set(
        (policies ?? [])
          .map((p: { weather_region_id: string | null }) => p.weather_region_id)
          .filter((id): id is string => id != null),
      ),
    ];

    if (regionIds.length === 0) {
      res.status(200).json({ fetched: 0, stale: 0, errors: 0, message: "No active regions" });
      return;
    }

    const result = await fetchWeatherForActiveRegions(regionIds, serviceClient as any);

    insuranceLogger.info({
      operation: "weather_fetch",
      fetched: result.fetched,
      stale: result.stale,
      errors: result.errors,
      regionCount: regionIds.length,
    });

    res.status(200).json(result);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    insuranceLogger.error({
      operation: "weather_fetch",
      error: errorMessage,
    });
    res.status(500).json({ error: errorMessage });
  }
});

export default router;
