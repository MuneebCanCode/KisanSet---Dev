/**
 * Weather Oracle Service for parametric weather insurance.
 * Fetches weather data from OpenWeatherMap API, stores readings as weather_snapshot
 * records, and resolves GPS coordinates to weather regions.
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.8
 */

import axios from "axios";
import {
  WEATHER_REGIONS,
  ORACLE_STALENESS_THRESHOLD_MS,
  RETRY_CONFIG,
} from "@kisanset/shared/constants.js";
import type { WeatherRegion } from "@kisanset/shared/types.js";
import type { createClient } from "@supabase/supabase-js";

// ─── Types ──────────────────────────────────────────────────────────────────

type SupabaseClient = ReturnType<typeof createClient>;

export interface WeatherFetchResult {
  fetched: number;
  stale: number;
  errors: number;
}

/** Shape of the OpenWeatherMap "Current Weather Data" API response (relevant fields). */
interface OpenWeatherMapResponse {
  dt: number; // Unix timestamp of observation
  main: {
    temp: number; // Temperature in Celsius (when units=metric)
  };
  rain?: {
    "1h"?: number; // Rainfall in mm over last 1 hour
    "3h"?: number; // Rainfall in mm over last 3 hours
  };
}

// ─── Weather Fetching ───────────────────────────────────────────────────────

/**
 * Fetches weather data from OpenWeatherMap for all active weather regions.
 * Stores readings as weather_snapshot records in the database.
 * Marks readings older than 60 minutes as "stale".
 * Retries failed requests up to 3 times with exponential backoff.
 *
 * Deduplicates region fetches — builds a Set<string> of unique activeRegionIds
 * before iterating so each region is fetched only once even if multiple policies
 * reference the same region.
 */
export async function fetchWeatherForActiveRegions(
  activeRegionIds: string[],
  supabase: SupabaseClient,
): Promise<WeatherFetchResult> {
  const apiKey = process.env.OPENWEATHERMAP_API_KEY;
  if (!apiKey) {
    throw new Error("OPENWEATHERMAP_API_KEY environment variable is not set");
  }

  let fetched = 0;
  let stale = 0;
  let errors = 0;

  // Deduplicate region IDs
  const uniqueRegionIds = new Set<string>(activeRegionIds);

  const regions = WEATHER_REGIONS.filter((r) =>
    uniqueRegionIds.has(r.region_id),
  );

  for (const region of regions) {
    try {
      const weatherData = await fetchWithRetry(
        region.representative_coords,
        apiKey,
      );

      const observationTimestampMs = weatherData.dt * 1000;
      const observationAge = Date.now() - observationTimestampMs;
      const status =
        observationAge > ORACLE_STALENESS_THRESHOLD_MS ? "stale" : "valid";

      if (status === "stale") {
        stale++;
      } else {
        fetched++;
      }

      // Store rainfall snapshot
      await storeWeatherSnapshot(supabase, {
        region_id: region.region_id,
        metric_type: "rainfall",
        value: weatherData.rain?.["1h"] ?? 0,
        confidence: 1.0,
        observation_timestamp: new Date(observationTimestampMs).toISOString(),
        region_lat: region.representative_coords.lat,
        region_lng: region.representative_coords.lng,
        status,
        source: "openweathermap",
      });

      // Store temperature snapshot
      await storeWeatherSnapshot(supabase, {
        region_id: region.region_id,
        metric_type: "temperature",
        value: weatherData.main.temp,
        confidence: 1.0,
        observation_timestamp: new Date(observationTimestampMs).toISOString(),
        region_lat: region.representative_coords.lat,
        region_lng: region.representative_coords.lng,
        status,
        source: "openweathermap",
      });
    } catch (err) {
      errors++;
      console.error(
        `[weather-oracle] Failed to fetch weather for region ${region.region_id}:`,
        err instanceof Error ? err.message : err,
      );

      // Record "unavailable" status on persistent failure
      await storeWeatherSnapshot(supabase, {
        region_id: region.region_id,
        metric_type: "rainfall",
        value: 0,
        confidence: 0,
        observation_timestamp: new Date().toISOString(),
        region_lat: region.representative_coords.lat,
        region_lng: region.representative_coords.lng,
        status: "unavailable",
        source: "openweathermap",
      });
    }
  }

  return { fetched, stale, errors };
}

// ─── OpenWeatherMap API ─────────────────────────────────────────────────────

/**
 * Fetches weather data from OpenWeatherMap with retry logic.
 * Uses exponential backoff: 5s, 10s, 20s (from RETRY_CONFIG).
 */
async function fetchWithRetry(
  coords: { lat: number; lng: number },
  apiKey: string,
): Promise<OpenWeatherMapResponse> {
  let lastError: Error | undefined;

  for (let attempt = 0; attempt < RETRY_CONFIG.attempts; attempt++) {
    try {
      const url = `https://api.openweathermap.org/data/2.5/weather?lat=${coords.lat}&lon=${coords.lng}&appid=${apiKey}&units=metric`;
      const response = await axios.get<OpenWeatherMapResponse>(url, {
        timeout: 10_000,
      });
      return response.data;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      console.warn(
        `[weather-oracle] Attempt ${attempt + 1}/${RETRY_CONFIG.attempts} failed for (${coords.lat}, ${coords.lng}): ${lastError.message}`,
      );

      // Don't wait after the last attempt
      if (attempt < RETRY_CONFIG.attempts - 1) {
        const delayMs =
          RETRY_CONFIG.baseDelayMs * RETRY_CONFIG.multiplier ** attempt;
        await sleep(delayMs);
      }
    }
  }

  throw lastError ?? new Error("All retry attempts failed");
}

// ─── Database Storage ───────────────────────────────────────────────────────

interface WeatherSnapshotInsert {
  region_id: string;
  metric_type: "rainfall" | "temperature";
  value: number;
  confidence: number;
  observation_timestamp: string;
  region_lat: number;
  region_lng: number;
  status: "valid" | "stale" | "unavailable";
  source: string;
}

/**
 * Stores a weather snapshot record in the database.
 *
 * // TODO: Support multi-source aggregation (NOAA, Meteostat, satellite data)
 * // When multiple sources are available, aggregate readings and compute
 * // a weighted confidence score before storing.
 */
async function storeWeatherSnapshot(
  supabase: SupabaseClient,
  snapshot: WeatherSnapshotInsert,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- no generated DB types
  const { error } = await (supabase as any)
    .from("weather_snapshots")
    .insert(snapshot);

  if (error) {
    console.error(
      `[weather-oracle] Failed to store weather snapshot for region ${snapshot.region_id}:`,
      error.message,
    );
  }
}

// ─── Region Resolution ──────────────────────────────────────────────────────

/**
 * Resolves GPS coordinates to a weather_region_id.
 * First checks bounding box containment, then falls back to nearest
 * region by Haversine distance.
 */
export function resolveWeatherRegion(lat: number, lng: number): string {
  // Check bounding box containment first
  for (const region of WEATHER_REGIONS) {
    const { north, south, east, west } = region.bounding_box;
    if (lat <= north && lat >= south && lng <= east && lng >= west) {
      return region.region_id;
    }
  }

  // Fallback: nearest by Haversine distance
  let nearest = WEATHER_REGIONS[0];
  let minDist = Infinity;
  for (const region of WEATHER_REGIONS) {
    const dist = haversineDistance(
      lat,
      lng,
      region.representative_coords.lat,
      region.representative_coords.lng,
    );
    if (dist < minDist) {
      minDist = dist;
      nearest = region;
    }
  }
  return nearest.region_id;
}

// ─── Haversine Distance ─────────────────────────────────────────────────────

/**
 * Convert degrees to radians.
 */
function toRad(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Calculate the great-circle distance between two GPS coordinates
 * using the Haversine formula.
 *
 * Reuses the same formula as frontend/src/lib/geo.ts.
 *
 * @param lat1 - Latitude of point 1 in degrees
 * @param lng1 - Longitude of point 1 in degrees
 * @param lat2 - Latitude of point 2 in degrees
 * @param lng2 - Longitude of point 2 in degrees
 * @returns Distance in meters
 */
export function haversineDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371000; // Earth's radius in meters
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// ─── Utilities ──────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
