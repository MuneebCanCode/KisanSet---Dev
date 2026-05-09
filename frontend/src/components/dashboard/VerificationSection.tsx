"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSupabase } from "@/components/providers/SupabaseProvider";
import { subscribeToSession } from "@/lib/realtime";
import { isDemoMode } from "@/lib/demo";
import { apiUrl } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import QRCodeDisplay from "@/components/dashboard/QRCodeDisplay";
import ThreeFactorProgress from "@/components/dashboard/ThreeFactorProgress";
import VerificationResult from "@/components/dashboard/VerificationResult";
import type { VerificationSession } from "@/lib/types";

interface VerificationSectionProps {
  onSessionChange?: (session: VerificationSession | null) => void;
}

function makeDemoSession(overrides: Partial<VerificationSession> = {}): VerificationSession {
  return {
    id: "demo-session-001",
    farmer_id: "demo-farmer-001",
    session_token: "demo-token-abc123",
    desktop_gmail: "demo@kisanset.app",
    mobile_gmail: null,
    status: "pending",
    ai_result: null,
    geo_result: null,
    liveness_result: null,
    ipfs_hash: null,
    cnft_mint_address: null,
    error_details: null,
    expires_at: new Date(Date.now() + 600_000).toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

export default function VerificationSection({ onSessionChange }: VerificationSectionProps = {}) {
  const { supabase, session: authSession, isDemo } = useSupabase();

  const [session, setSession] = useState<VerificationSession | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unsubscribeRef = useRef<(() => void) | null>(null);
  const demoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    onSessionChange?.(session);
  }, [session, onSessionChange]);

  useEffect(() => {
    return () => {
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
      }
      if (demoTimerRef.current) {
        clearTimeout(demoTimerRef.current);
      }
    };
  }, []);

  const startRealtimeSubscription = useCallback(
    (sessionId: string) => {
      if (unsubscribeRef.current) unsubscribeRef.current();
      if (!supabase) return;

      unsubscribeRef.current = subscribeToSession(
        supabase,
        sessionId,
        (updatedSession) => setSession(updatedSession)
      );
    },
    [supabase]
  );

  /**
   * Demo mode: simulate the full verification flow with timed transitions.
   */
  function runDemoFlow() {
    const token = "demo-token-" + Math.random().toString(36).slice(2, 10);
    setSessionToken(token);
    setSession(makeDemoSession({ session_token: token }));

    // pending → mobile_connected after 3s
    demoTimerRef.current = setTimeout(() => {
      setSession((s) =>
        s ? { ...s, status: "mobile_connected", mobile_gmail: "demo@kisanset.app" } : s
      );

      // mobile_connected → verifying after 2s
      demoTimerRef.current = setTimeout(() => {
        setSession((s) => (s ? { ...s, status: "verifying" } : s));

        // verifying → complete after 4s (simulate checks finishing)
        demoTimerRef.current = setTimeout(() => {
          setSession((s) =>
            s
              ? {
                  ...s,
                  status: "complete",
                  ai_result: {
                    crop_type: "wheat",
                    health_score: 87,
                    yield_estimate: 1450,
                    confidence: 0.92,
                  },
                  geo_result: {
                    status: "pass",
                    device_lat: 31.5204,
                    device_lng: 74.3587,
                    matched_plot_id: "demo-plot-1",
                  },
                  liveness_result: {
                    status: "pass",
                    is_live: true,
                    confidence: 0.97,
                  },
                  ipfs_hash: "QmDemo1234567890abcdefIPFSHashExample",
                  cnft_mint_address: "DemoMintAddress1234567890abcdefghijk",
                }
              : s
          );
        }, 4000);
      }, 2000);
    }, 3000);
  }

  async function handleStartVerification() {
    setLoading(true);
    setError(null);
    setSession(null);
    setSessionToken(null);

    if (unsubscribeRef.current) {
      unsubscribeRef.current();
      unsubscribeRef.current = null;
    }
    if (demoTimerRef.current) {
      clearTimeout(demoTimerRef.current);
      demoTimerRef.current = null;
    }

    // Demo mode: simulate locally
    if (isDemo || isDemoMode()) {
      runDemoFlow();
      setLoading(false);
      return;
    }

    try {
      // Get fresh access token from Supabase auth
      let accessToken: string | undefined;
      if (supabase) {
        // Try getSession first, fall back to checking cookies
        const { data } = await supabase.auth.getSession();
        accessToken = data?.session?.access_token;

        // If getSession returns null, try refreshing
        if (!accessToken) {
          const { data: refreshData } = await supabase.auth.refreshSession();
          accessToken = refreshData?.session?.access_token;
        }
      }

      if (!accessToken) {
        setError("Not authenticated. Please log out and log in again.");
        setLoading(false);
        return;
      }

      console.log("[VerificationSection] Token obtained, length:", accessToken.length);

      const res = await fetch(apiUrl("/api/verify/initiate"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${accessToken}`,
        },
        credentials: "include",
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (body.redirect) {
          setError("Please complete your profile before starting verification.");
          // Auto-redirect to profile page after a short delay
          setTimeout(() => window.location.assign(body.redirect), 1500);
          setLoading(false);
          return;
        }
        setError(body.error ?? `Failed to start verification (${res.status})`);
        setLoading(false);
        return;
      }

      const data = await res.json();
      const { sessionId, sessionToken: token } = data;

      setSessionToken(token);
      setSession(makeDemoSession({ id: sessionId, session_token: token }));
      startRealtimeSubscription(sessionId);
    } catch {
      setError("An unexpected error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleStartNew() {
    if (unsubscribeRef.current) {
      unsubscribeRef.current();
      unsubscribeRef.current = null;
    }
    if (demoTimerRef.current) {
      clearTimeout(demoTimerRef.current);
      demoTimerRef.current = null;
    }
    setSession(null);
    setSessionToken(null);
    setError(null);
  }

  // No active session
  if (!session) {
    return (
      <Card className="border-white/10 bg-white/5">
        <CardHeader>
          <CardTitle className="text-white">Crop Verification</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-gray-400">
            Start a verification session to prove your crop yield and unlock micro-loans.
          </p>
          {(isDemo || isDemoMode()) && (
            <div className="rounded-lg border border-solana-purple/30 bg-solana-purple/10 p-2">
              <p className="text-xs text-solana-purple">
                Demo Mode — verification will be simulated automatically
              </p>
            </div>
          )}
          {error && (
            <p className="text-sm text-red-400" role="alert">{error}</p>
          )}
          <Button
            onClick={handleStartVerification}
            disabled={loading}
            className="bg-emerald text-white hover:bg-emerald-dark disabled:opacity-50"
            size="lg"
          >
            {loading ? "Starting…" : "Start Verification"}
          </Button>
        </CardContent>
      </Card>
    );
  }

  // Terminal states
  if (session.status === "complete" || session.status === "cnft_failed" || session.status === "failed") {
    return (
      <Card className="border-white/10 bg-white/5">
        <CardHeader>
          <CardTitle className="text-white">Crop Verification</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <ThreeFactorProgress session={session} />
          <VerificationResult session={session} onStartNew={handleStartNew} />
        </CardContent>
      </Card>
    );
  }

  // Active session
  return (
    <Card className="border-white/10 bg-white/5">
      <CardHeader>
        <CardTitle className="text-white">Crop Verification</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {session.status === "pending" && sessionToken && (
          <div className="space-y-4">
            <QRCodeDisplay sessionToken={sessionToken} />
            <div className="flex items-center justify-center gap-2 text-sm text-gray-400">
              <span className="h-2 w-2 animate-pulse rounded-full bg-yellow-400" />
              Waiting for mobile connection…
            </div>
          </div>
        )}
        {session.status === "mobile_connected" && (
          <div className="space-y-4">
            <div className="flex items-center justify-center gap-2 text-sm text-emerald">
              <span className="h-2 w-2 rounded-full bg-emerald" />
              Mobile connected — awaiting crop capture
            </div>
            <ThreeFactorProgress session={session} />
          </div>
        )}
        {session.status === "verifying" && (
          <div className="space-y-4">
            <div className="flex items-center justify-center gap-2 text-sm text-yellow-400">
              <span className="h-2 w-2 animate-pulse rounded-full bg-yellow-400" />
              Verification in progress…
            </div>
            <ThreeFactorProgress session={session} />
          </div>
        )}
        {!session.status && (
          <div className="space-y-3">
            <Skeleton className="h-64 w-64 mx-auto" />
            <Skeleton className="h-4 w-48 mx-auto" />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
