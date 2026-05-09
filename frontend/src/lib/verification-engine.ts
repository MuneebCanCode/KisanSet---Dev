import type { AiResult, GeoResult, LivenessResult, LandPlot } from "@/lib/types";
import { VERIFICATION_CONFIDENCE_THRESHOLD } from "@/lib/constants";
import { runAiCropAnalysis } from "@/lib/ai-crop";
import { runGeofenceCheck } from "@/lib/geo";
import { runLivenessDetection } from "@/lib/liveness";
import { apiUrl } from "@/lib/api";

export interface VerificationCheckResults {
  ai: AiResult | null;
  geo: GeoResult | null;
  liveness: LivenessResult | null;
  allPassed: boolean;
  failedChecks: string[];
}

export type CheckName = "ai" | "geo" | "liveness";

export interface ProgressUpdate {
  check: CheckName;
  status: "pass" | "fail" | "error";
  result: AiResult | GeoResult | LivenessResult | null;
}

/**
 * Run the three-factor verification pipeline.
 *
 * 1. POSTs to /api/verify/start to set session status to "verifying"
 * 2. Runs AI crop analysis, geofence check, and liveness detection in parallel
 * 3. Determines pass/fail per check
 * 4. If all pass: POSTs proof bundle to /api/verify/complete
 * 5. If any fail: POSTs failure details to /api/verify/failed
 *
 * @param sessionId - The verification session ID
 * @param imageBlob - The captured crop photo blob
 * @param farmerLandPlots - The farmer's registered land plots
 * @param onProgress - Optional callback for individual check completions
 * @returns The verification check results
 */
export async function runThreeFactorVerification(
  sessionId: string,
  imageBlob: Blob,
  farmerLandPlots: LandPlot[],
  onProgress?: (update: ProgressUpdate) => void
): Promise<VerificationCheckResults> {
  // Step 1: POST to /api/verify/start to transition status to "verifying"
  const startResponse = await fetch(apiUrl("/api/verify/start"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId }),
  });

  if (!startResponse.ok) {
    const errorData = await startResponse.json().catch(() => ({}));
    throw new Error(
      `Failed to start verification: ${errorData.error || startResponse.statusText}`
    );
  }

  // Step 2: Run all three checks in parallel
  const [aiSettled, geoSettled, livenessSettled] = await Promise.allSettled([
    runAiCropAnalysis(imageBlob),
    runGeofenceCheck(farmerLandPlots),
    runLivenessDetection(imageBlob),
  ]);

  // Extract results
  const aiResult: AiResult | null =
    aiSettled.status === "fulfilled" ? aiSettled.value : null;
  const geoResult: GeoResult | null =
    geoSettled.status === "fulfilled" ? geoSettled.value : null;
  const livenessResult: LivenessResult | null =
    livenessSettled.status === "fulfilled" ? livenessSettled.value : null;

  // Report progress for each check
  if (onProgress) {
    if (aiSettled.status === "fulfilled") {
      const aiPassed = aiResult!.confidence >= VERIFICATION_CONFIDENCE_THRESHOLD;
      onProgress({
        check: "ai",
        status: aiPassed ? "pass" : "fail",
        result: aiResult,
      });
    } else {
      onProgress({ check: "ai", status: "error", result: null });
    }

    if (geoSettled.status === "fulfilled") {
      const geoPassed = geoResult!.status === "pass";
      onProgress({
        check: "geo",
        status: geoPassed ? "pass" : "fail",
        result: geoResult,
      });
    } else {
      onProgress({ check: "geo", status: "error", result: null });
    }

    if (livenessSettled.status === "fulfilled") {
      const livenessPassed = livenessResult!.is_live === true;
      onProgress({
        check: "liveness",
        status: livenessPassed ? "pass" : "fail",
        result: livenessResult,
      });
    } else {
      onProgress({ check: "liveness", status: "error", result: null });
    }
  }

  // Step 3: Determine pass/fail per check
  const aiPassed =
    aiResult !== null &&
    aiResult.confidence >= VERIFICATION_CONFIDENCE_THRESHOLD;
  const geoPassed = geoResult !== null && geoResult.status === "pass";
  const livenessPassed =
    livenessResult !== null && livenessResult.is_live === true;

  const failedChecks: string[] = [];
  if (!aiPassed) failedChecks.push("ai");
  if (!geoPassed) failedChecks.push("geo");
  if (!livenessPassed) failedChecks.push("liveness");

  const allPassed = failedChecks.length === 0;

  // Step 4/5: POST results to the appropriate endpoint
  if (allPassed) {
    // Convert image blob to base64 for the proof bundle
    const imageBase64 = await blobToBase64(imageBlob);

    await fetch(apiUrl("/api/verify/complete"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        imageBlob: imageBase64,
        aiResult,
        geoResult,
        livenessResult,
      }),
    });
  } else {
    await fetch(apiUrl("/api/verify/failed"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        failedChecks,
        checkResults: {
          ai: aiResult,
          geo: geoResult,
          liveness: livenessResult,
        },
      }),
    });
  }

  return {
    ai: aiResult,
    geo: geoResult,
    liveness: livenessResult,
    allPassed,
    failedChecks,
  };
}

/**
 * Convert a Blob to a base64-encoded string.
 */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Failed to convert blob to base64"));
      }
    };
    reader.onerror = () => reject(new Error("FileReader error"));
    reader.readAsDataURL(blob);
  });
}
