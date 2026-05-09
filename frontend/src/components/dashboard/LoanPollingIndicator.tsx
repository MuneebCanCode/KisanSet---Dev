"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { authFetch } from "@/lib/auth-fetch";
import { POLLING_INTERVAL_MS, MAX_POLL_ATTEMPTS } from "@/lib/constants";

interface LoanPollingIndicatorProps {
  loanId: string;
  onComplete?: () => void;
}

type PollingState =
  | "polling"
  | "disbursed"
  | "tx_failed"
  | "timeout";

interface LoanStatusResponse {
  id: string;
  status: string;
  amountUsdc: number;
  txSignature: string | null;
  errorDetails: string | null;
}

/**
 * Polls /api/loan/status/{loanId} every 3 seconds for up to 60 attempts (~3 min).
 *
 * - During polling: shows a progress spinner
 * - On "disbursed": shows success with tx_signature link to Solana Explorer
 * - On "tx_failed": shows error with retry button calling /api/loan/retry/{loanId}
 * - On timeout (60 polls): shows "Transaction Timed Out" with retry button
 */
export default function LoanPollingIndicator({
  loanId,
  onComplete,
}: LoanPollingIndicatorProps) {
  const [state, setState] = useState<PollingState>("polling");
  const [txSignature, setTxSignature] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [pollCount, setPollCount] = useState(0);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollCountRef = useRef(0);

  const network = typeof window !== "undefined"
    ? (process.env.NEXT_PUBLIC_SOLANA_NETWORK ?? "devnet")
    : "devnet";

  const stopPolling = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const pollStatus = useCallback(async () => {
    pollCountRef.current += 1;
    setPollCount(pollCountRef.current);

    // Check timeout
    if (pollCountRef.current >= MAX_POLL_ATTEMPTS) {
      stopPolling();
      setState("timeout");
      return;
    }

    try {
      const res = await authFetch(`/api/loan/status/${loanId}`);
      if (!res.ok) return; // Keep polling on transient errors

      const data: LoanStatusResponse = await res.json();

      if (data.status === "disbursed") {
        stopPolling();
        setTxSignature(data.txSignature);
        setState("disbursed");
        onComplete?.();
      } else if (data.status === "tx_failed") {
        stopPolling();
        setErrorDetails(data.errorDetails);
        setState("tx_failed");
      }
      // "pending" — keep polling
    } catch {
      // Network error — keep polling
    }
  }, [loanId, stopPolling, onComplete]);

  const startPolling = useCallback(() => {
    pollCountRef.current = 0;
    setPollCount(0);
    setState("polling");
    stopPolling();

    // Poll immediately, then at interval
    pollStatus();
    intervalRef.current = setInterval(pollStatus, POLLING_INTERVAL_MS);
  }, [pollStatus, stopPolling]);

  useEffect(() => {
    startPolling();
    return stopPolling;
  }, [startPolling, stopPolling]);

  async function handleRetry() {
    setRetrying(true);
    setErrorDetails(null);

    try {
      const res = await authFetch(`/api/loan/retry/${loanId}`, {
        method: "POST",
      });

      if (res.status === 202) {
        // Restart polling
        startPolling();
      } else {
        const body = await res.json().catch(() => ({}));
        setErrorDetails(body.error ?? `Retry failed (${res.status})`);
        setState("tx_failed");
      }
    } catch {
      setErrorDetails("An unexpected error occurred during retry.");
      setState("tx_failed");
    } finally {
      setRetrying(false);
    }
  }

  return (
    <Card className="border-white/10 bg-white/5">
      <CardHeader>
        <CardTitle className="text-white">Loan Disbursement</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Polling state */}
        {state === "polling" && (
          <div className="flex flex-col items-center gap-3 py-4">
            <svg
              className="h-8 w-8 animate-spin text-emerald"
              viewBox="0 0 24 24"
              fill="none"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
              />
            </svg>
            <p className="text-sm text-gray-400">
              Processing your loan on Solana…
            </p>
            <p className="text-xs text-gray-500">
              Poll {pollCount} / {MAX_POLL_ATTEMPTS}
            </p>
          </div>
        )}

        {/* Disbursed — success */}
        {state === "disbursed" && (
          <div className="flex flex-col items-center gap-3 py-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald/20">
              <svg
                className="h-6 w-6 text-emerald"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M5 13l4 4L19 7"
                />
              </svg>
            </div>
            <p className="text-sm font-medium text-emerald">
              Loan Disbursed Successfully!
            </p>
            {txSignature && (
              <a
                href={`https://explorer.solana.com/tx/${txSignature}?cluster=${network}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-solana-purple hover:underline break-all"
              >
                View on Solana Explorer →
              </a>
            )}
          </div>
        )}

        {/* Transaction failed */}
        {state === "tx_failed" && (
          <div className="flex flex-col items-center gap-3 py-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-500/20">
              <svg
                className="h-6 w-6 text-red-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </div>
            <p className="text-sm font-medium text-red-400">
              Transaction Failed
            </p>
            {errorDetails && (
              <p className="text-xs text-gray-500 text-center max-w-xs">
                {errorDetails}
              </p>
            )}
            <Button
              onClick={handleRetry}
              disabled={retrying}
              variant="outline"
              size="sm"
              className="border-red-400/30 text-red-400 hover:bg-red-400/10"
            >
              {retrying ? "Retrying…" : "Retry Transaction"}
            </Button>
          </div>
        )}

        {/* Timeout */}
        {state === "timeout" && (
          <div className="flex flex-col items-center gap-3 py-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-yellow-500/20">
              <svg
                className="h-6 w-6 text-yellow-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </div>
            <p className="text-sm font-medium text-yellow-400">
              Transaction Timed Out
            </p>
            <p className="text-xs text-gray-500 text-center max-w-xs">
              The transaction did not confirm within the expected time. You can
              retry the disbursement.
            </p>
            <Button
              onClick={handleRetry}
              disabled={retrying}
              variant="outline"
              size="sm"
              className="border-yellow-400/30 text-yellow-400 hover:bg-yellow-400/10"
            >
              {retrying ? "Retrying…" : "Retry Transaction"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
