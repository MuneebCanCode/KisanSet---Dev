"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { authFetch } from "@/lib/auth-fetch";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";

interface ProxyLoanPanelProps {
  farmerId: string;
  walletAddress?: string | null;
}

type PanelState = "loading" | "no-wallet" | "no-verification" | "form" | "polling" | "disbursed" | "tx_failed" | "timeout";

const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 60;

export default function ProxyLoanPanel({ farmerId, walletAddress }: ProxyLoanPanelProps) {
  const [state, setState] = useState<PanelState>("loading");
  const [amount, setAmount] = useState(50);
  const [verificationSessionId, setVerificationSessionId] = useState("");
  const [loanId, setLoanId] = useState<string | null>(null);
  const [txSignature, setTxSignature] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pollCount, setPollCount] = useState(0);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollCountRef = useRef(0);

  const network = typeof window !== "undefined"
    ? (process.env.NEXT_PUBLIC_SOLANA_NETWORK ?? "devnet")
    : "devnet";

  // Auto-fetch latest verification session on mount
  useEffect(() => {
    if (!walletAddress) {
      setState("no-wallet");
      return;
    }

    (async () => {
      try {
        const res = await authFetch(`/api/agent/farmers/${farmerId}/verification/latest`);
        if (res.ok) {
          const data = await res.json();
          setVerificationSessionId(data.id);
          setState("form");
        } else {
          setState("no-verification");
        }
      } catch {
        setState("no-verification");
      }
    })();
  }, [farmerId, walletAddress]);

  // Polling logic
  const stopPolling = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const pollStatus = useCallback(async () => {
    if (!loanId) return;

    pollCountRef.current += 1;
    setPollCount(pollCountRef.current);

    if (pollCountRef.current >= MAX_POLL_ATTEMPTS) {
      stopPolling();
      setState("timeout");
      return;
    }

    try {
      const res = await authFetch(`/api/agent/farmers/${farmerId}/loan/status/${loanId}`);
      if (!res.ok) return;

      const data = await res.json();

      if (data.status === "disbursed") {
        stopPolling();
        setTxSignature(data.txSignature);
        setState("disbursed");
      } else if (data.status === "tx_failed") {
        stopPolling();
        setErrorMessage(data.errorDetails || "Solana transaction failed");
        setState("tx_failed");
      }
    } catch {
      // Keep polling on network errors
    }
  }, [loanId, farmerId, stopPolling]);

  const startPolling = useCallback((newLoanId: string) => {
    setLoanId(newLoanId);
    pollCountRef.current = 0;
    setPollCount(0);
    setState("polling");
    stopPolling();

    // Need to poll with the loanId directly since state may not be updated yet
    const poll = async () => {
      pollCountRef.current += 1;
      setPollCount(pollCountRef.current);

      if (pollCountRef.current >= MAX_POLL_ATTEMPTS) {
        if (intervalRef.current) clearInterval(intervalRef.current);
        setState("timeout");
        return;
      }

      try {
        const res = await authFetch(`/api/agent/farmers/${farmerId}/loan/status/${newLoanId}`);
        if (!res.ok) return;
        const data = await res.json();

        if (data.status === "disbursed") {
          if (intervalRef.current) clearInterval(intervalRef.current);
          setTxSignature(data.txSignature);
          setState("disbursed");
        } else if (data.status === "tx_failed") {
          if (intervalRef.current) clearInterval(intervalRef.current);
          setErrorMessage(data.errorDetails || "Solana transaction failed");
          setState("tx_failed");
        }
      } catch {
        // Keep polling
      }
    };

    poll();
    intervalRef.current = setInterval(poll, POLL_INTERVAL_MS);
  }, [farmerId, stopPolling]);

  useEffect(() => {
    return stopPolling;
  }, [stopPolling]);

  async function handleSubmit() {
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await authFetch(`/api/agent/farmers/${farmerId}/loan/request`, {
        method: "POST",
        body: JSON.stringify({
          verificationSessionId,
          amountUsdc: amount,
        }),
      });

      if (res.status === 202) {
        const data = await res.json();
        startPolling(data.loanId);
      } else {
        const data = await res.json().catch(() => null);
        setErrorMessage(data?.error || `Failed (${res.status})`);
      }
    } catch {
      setErrorMessage("Network error");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <Card className="border-emerald-500/20 bg-emerald-500/5">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-emerald-400">Loan Request</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">

          {/* Loading */}
          {state === "loading" && (
            <p className="text-sm text-gray-400">Checking prerequisites…</p>
          )}

          {/* No wallet connected */}
          {state === "no-wallet" && (
            <div className="rounded-lg px-4 py-3 text-sm border border-yellow-500/30 bg-yellow-500/10 text-yellow-400">
              This farmer does not have a Phantom wallet connected. Please connect a wallet first using the wallet section above.
            </div>
          )}

          {/* No verification session */}
          {state === "no-verification" && (
            <div className="rounded-lg px-4 py-3 text-sm border border-yellow-500/30 bg-yellow-500/10 text-yellow-400">
              No completed verification found for this farmer. Please complete identity verification first.
            </div>
          )}

          {/* Loan request form */}
          {state === "form" && (
            <>
              <p className="text-sm text-gray-400">
                Verification complete. Select a loan amount to disburse USDC to the farmer&apos;s Phantom wallet via Solana.
              </p>

              <div className="space-y-2">
                <Label className="text-gray-300">
                  Loan Amount: <span className="text-emerald-400 font-semibold">{amount} USDC</span>
                </Label>
                <Slider
                  value={[amount]}
                  onValueChange={([v]) => setAmount(v)}
                  min={10}
                  max={500}
                  step={5}
                  className="py-2"
                />
                <div className="flex justify-between text-xs text-gray-500">
                  <span>10 USDC</span>
                  <span>500 USDC</span>
                </div>
              </div>

              {errorMessage && (
                <div className="rounded-lg px-4 py-3 text-sm border border-red-500/30 bg-red-500/10 text-red-400">
                  {errorMessage}
                </div>
              )}

              <Button
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {isSubmitting ? "Requesting…" : `Request ${amount} USDC Loan`}
              </Button>
            </>
          )}

          {/* Polling — Solana tx in progress */}
          {state === "polling" && (
            <div className="flex flex-col items-center gap-3 py-4">
              <svg className="h-8 w-8 animate-spin text-emerald-400" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              <p className="text-sm text-gray-400">Processing loan on Solana…</p>
              <p className="text-xs text-gray-500">Poll {pollCount} / {MAX_POLL_ATTEMPTS}</p>
            </div>
          )}

          {/* Disbursed — success */}
          {state === "disbursed" && (
            <div className="flex flex-col items-center gap-3 py-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/20">
                <svg className="h-6 w-6 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <p className="text-sm font-medium text-emerald-400">Loan Disbursed Successfully!</p>
              {txSignature && (
                <a
                  href={`https://explorer.solana.com/tx/${txSignature}?cluster=${network}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-purple-400 hover:underline break-all"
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
                <svg className="h-6 w-6 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </div>
              <p className="text-sm font-medium text-red-400">Transaction Failed</p>
              {errorMessage && (
                <p className="text-xs text-gray-500 text-center max-w-xs">{errorMessage}</p>
              )}
              <Button
                onClick={() => { setErrorMessage(null); setState("form"); }}
                variant="outline"
                size="sm"
                className="border-red-400/30 text-red-400 hover:bg-red-400/10"
              >
                Try Again
              </Button>
            </div>
          )}

          {/* Timeout */}
          {state === "timeout" && (
            <div className="flex flex-col items-center gap-3 py-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-yellow-500/20">
                <svg className="h-6 w-6 text-yellow-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <p className="text-sm font-medium text-yellow-400">Transaction Timed Out</p>
              <p className="text-xs text-gray-500 text-center max-w-xs">
                The transaction did not confirm within the expected time.
              </p>
              <Button
                onClick={() => { setErrorMessage(null); setState("form"); }}
                variant="outline"
                size="sm"
                className="border-yellow-400/30 text-yellow-400 hover:bg-yellow-400/10"
              >
                Try Again
              </Button>
            </div>
          )}

        </CardContent>
      </Card>
    </motion.div>
  );
}
