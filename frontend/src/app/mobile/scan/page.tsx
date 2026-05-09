"use client";

import { useState, useCallback, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import { Skeleton } from "@/components/ui/skeleton";
import { authFetch } from "@/lib/auth-fetch";
import type { VerificationSession, LandPlot } from "@/lib/types";

// Lazy-load QRScanner and ManualTokenInput with ssr: false
// (browser-only APIs: camera, html5-qrcode)
const QRScanner = dynamic(
  () =>
    import("@/components/mobile/QRScanner").then((mod) => mod.QRScanner),
  {
    ssr: false,
    loading: () => <QRScannerSkeleton />,
  }
);

const ManualTokenInput = dynamic(
  () =>
    import("@/components/mobile/ManualTokenInput").then(
      (mod) => mod.ManualTokenInput
    ),
  {
    ssr: false,
    loading: () => <ManualInputSkeleton />,
  }
);

function QRScannerSkeleton() {
  return (
    <div className="mx-auto w-full max-w-sm">
      <Skeleton className="aspect-square w-full rounded-lg" />
    </div>
  );
}

function ManualInputSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-4 w-48" />
      <div className="flex gap-2">
        <Skeleton className="h-8 flex-1" />
        <Skeleton className="h-8 w-20" />
      </div>
    </div>
  );
}

type ConnectionStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "error";

interface ConnectionError {
  message: string;
  status?: number;
}

/**
 * Inner component that reads searchParams.
 * Wrapped in Suspense by the page component.
 */
function ScanPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const tokenFromUrl = searchParams.get("token");

  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("idle");
  const [error, setError] = useState<ConnectionError | null>(null);
  const [, setSessionData] = useState<{
    session: VerificationSession;
    landPlots: LandPlot[];
  } | null>(null);

  const connectWithToken = useCallback(
    async (token: string) => {
      setConnectionStatus("connecting");
      setError(null);

      try {
        const response = await authFetch("/api/verify/connect", {
          method: "POST",
          body: JSON.stringify({ sessionToken: token }),
        });

        if (response.ok) {
          const data = await response.json();
          setSessionData({
            session: data.session,
            landPlots: data.landPlots,
          });
          setConnectionStatus("connected");

          // Store session data for the capture/verification flow (Task 10)
          // and navigate to the capture page
          sessionStorage.setItem(
            "kisanset_verification",
            JSON.stringify({
              sessionId: data.session.id,
              landPlots: data.landPlots,
            })
          );

          // Transition to the capture/verification flow
          router.push(`/mobile/capture?sessionId=${data.session.id}`);
          return;
        }

        // Handle specific error statuses
        const errorData = await response.json().catch(() => ({}));

        switch (response.status) {
          case 403:
            setError({
              message:
                "Identity mismatch: you must use the same Google account on both desktop and mobile.",
              status: 403,
            });
            break;
          case 409:
            setError({
              message:
                "This session is already connected. Please start a new verification from the desktop.",
              status: 409,
            });
            break;
          case 410:
            setError({
              message:
                "This session has expired. Please start a new verification from the desktop.",
              status: 410,
            });
            break;
          default:
            setError({
              message:
                errorData.error || "Failed to connect. Please try again.",
              status: response.status,
            });
        }
        setConnectionStatus("error");
      } catch {
        setError({
          message:
            "Network error. Please check your connection and try again.",
        });
        setConnectionStatus("error");
      }
    },
    [router]
  );

  // If a token was provided in the URL (from QR code), auto-connect
  const [autoConnectAttempted, setAutoConnectAttempted] = useState(false);
  if (tokenFromUrl && !autoConnectAttempted) {
    setAutoConnectAttempted(true);
    // Trigger connection in the next microtask to avoid setState during render
    Promise.resolve().then(() => connectWithToken(tokenFromUrl));
  }

  const handleTokenScanned = useCallback(
    (token: string) => {
      connectWithToken(token);
    },
    [connectWithToken]
  );

  const handleTokenSubmit = useCallback(
    (token: string) => {
      connectWithToken(token);
    },
    [connectWithToken]
  );

  const isConnecting = connectionStatus === "connecting";

  return (
    <motion.div
      className="flex min-h-screen flex-col items-center justify-start bg-background px-4 py-8"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
    >
      <div className="w-full max-w-md space-y-6">
        {/* Header */}
        <div className="text-center">
          <h1 className="text-2xl font-bold text-foreground">
            KisanSet Verification
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Scan the QR code displayed on your desktop to connect
          </p>
        </div>

        {/* Status Messages */}
        {connectionStatus === "connecting" && (
          <div className="rounded-lg border border-border bg-muted/50 p-4 text-center">
            <div className="mx-auto mb-2 h-6 w-6 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
            <p className="text-sm text-muted-foreground">
              Connecting to session...
            </p>
          </div>
        )}

        {connectionStatus === "connected" && (
          <div className="rounded-lg border border-emerald-500/50 bg-emerald-500/10 p-4 text-center">
            <p className="text-sm font-medium text-emerald-500">
              Connected! Redirecting to verification...
            </p>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-center">
            <p className="text-sm text-destructive">{error.message}</p>
            {(error.status === 410 || error.status === 409) && (
              <p className="mt-2 text-xs text-muted-foreground">
                Please go back to your desktop and start a new session.
              </p>
            )}
          </div>
        )}

        {/* QR Scanner — only show when not connected and no auto-connect token */}
        {connectionStatus !== "connected" && !tokenFromUrl && (
          <>
            <QRScanner onTokenScanned={handleTokenScanned} />

            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-background px-2 text-muted-foreground">
                  or
                </span>
              </div>
            </div>

            <ManualTokenInput
              onTokenSubmit={handleTokenSubmit}
              disabled={isConnecting}
            />
          </>
        )}
      </div>
    </motion.div>
  );
}

/**
 * Mobile scan page — entry point for the mobile verification flow.
 * Lazy-loads QR scanner and manual token input components.
 * After scanning/entering a token, validates the session via /api/verify/connect.
 */
export default function MobileScanPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen flex-col items-center justify-start bg-background px-4 py-8">
          <div className="w-full max-w-md space-y-6">
            <div className="text-center">
              <Skeleton className="mx-auto h-8 w-64" />
              <Skeleton className="mx-auto mt-2 h-4 w-48" />
            </div>
            <QRScannerSkeleton />
            <ManualInputSkeleton />
          </div>
        </div>
      }
    >
      <ScanPageContent />
    </Suspense>
  );
}
