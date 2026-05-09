import type { LandPlot, GeoResult } from "@/lib/types";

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
  lng2: number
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
  return R * c; // distance in meters
}

/**
 * Check if a device's GPS coordinates fall within any of the farmer's
 * registered land plots.
 *
 * @param deviceLat - Device latitude in degrees
 * @param deviceLng - Device longitude in degrees
 * @param plots - Array of farmer's registered land plots
 * @returns Object with pass status and optional matched plot ID
 */
export function isWithinGeofence(
  deviceLat: number,
  deviceLng: number,
  plots: LandPlot[]
): { pass: boolean; matchedPlotId?: string } {
  for (const plot of plots) {
    const distance = haversineDistance(
      deviceLat,
      deviceLng,
      plot.center_lat,
      plot.center_lng
    );
    if (distance <= plot.radius_m) {
      return { pass: true, matchedPlotId: plot.id };
    }
  }
  return { pass: false };
}

/**
 * Run the geofence check by requesting the device's GPS coordinates
 * via the Geolocation API and checking against all registered land plots.
 *
 * @param plots - Array of farmer's registered land plots
 * @returns GeoResult with pass/fail/unavailable status
 */
export async function runGeofenceCheck(
  plots: LandPlot[]
): Promise<GeoResult> {
  return new Promise<GeoResult>((resolve) => {
    if (!navigator.geolocation) {
      resolve({
        status: "unavailable",
        device_lat: 0,
        device_lng: 0,
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const deviceLat = position.coords.latitude;
        const deviceLng = position.coords.longitude;

        const { pass, matchedPlotId } = isWithinGeofence(
          deviceLat,
          deviceLng,
          plots
        );

        const result: GeoResult = {
          status: pass ? "pass" : "fail",
          device_lat: deviceLat,
          device_lng: deviceLng,
        };

        if (matchedPlotId) {
          result.matched_plot_id = matchedPlotId;
        }

        resolve(result);
      },
      (error) => {
        // Handle GPS permission denied or unavailable
        console.warn("Geolocation error:", error.message);
        resolve({
          status: "unavailable",
          device_lat: 0,
          device_lng: 0,
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  });
}
