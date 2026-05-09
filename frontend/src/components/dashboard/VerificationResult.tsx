"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { authFetch } from "@/lib/auth-fetch";
import type { VerificationSession } from "@/lib/types";

interface VerificationResultProps {
  session: VerificationSession;
  onStartNew: () => void;
}

/**
 * Displays the final verification result:
 * - On 'complete': success with cnft_mint_address and ipfs_hash links
 * - On 'cnft_failed': error with retry button (POSTs to /api/verify/cnft-retry)
 * - On 'failed': failure message with option to start a new session
 */
export default function VerificationResult({
  session,
  onStartNew,
}: VerificationResultProps) {
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  const network = process.env.NEXT_PUBLIC_SOLANA_NETWORK ?? "devnet";

  async function handleCnftRetry() {
    setRetrying(true);
    setRetryError(null);

    try {
      const res = await authFetch("/api/verify/cnft-retry", {
        method: "POST",
        body: JSON.stringify({ sessionId: session.id }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setRetryError(
          body.error ?? `Retry failed (${res.status})`
        );
      }
      // On success, the Realtime subscription will update the session status
    } catch {
      setRetryError("An unexpected error occurred. Please try again.");
    } finally {
      setRetrying(false);
    }
  }

  if (session.status === "complete") {
    return (
      <div className="space-y-4 rounded-xl border border-emerald/30 bg-emerald/5 p-6">
        <div className="flex items-center gap-2">
          <Badge className="bg-emerald/20 text-emerald">
            Verified
          </Badge>
          <span className="text-sm text-gray-300">
            Verification complete
          </span>
        </div>

        {session.cnft_mint_address && (
          <div className="space-y-1">
            <p className="text-xs text-gray-500">cNFT Mint Address</p>
            <a
              href={`https://explorer.solana.com/address/${session.cnft_mint_address}?cluster=${network}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-emerald hover:underline break-all font-mono"
            >
              {session.cnft_mint_address}
            </a>
          </div>
        )}

        {session.ipfs_hash && (
          <div className="space-y-1">
            <p className="text-xs text-gray-500">IPFS Proof</p>
            <a
              href={`https://gateway.pinata.cloud/ipfs/${session.ipfs_hash}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-[#9945FF] hover:underline break-all font-mono"
            >
              {session.ipfs_hash}
            </a>
          </div>
        )}
      </div>
    );
  }

  if (session.status === "cnft_failed") {
    return (
      <div className="space-y-4 rounded-xl border border-yellow-500/30 bg-yellow-500/5 p-6">
        <div className="flex items-center gap-2">
          <Badge variant="destructive">
            cNFT Minting Failed
          </Badge>
        </div>

        <p className="text-sm text-gray-300">
          Your verification was successful and the proof was uploaded to IPFS,
          but the cNFT minting step failed.
        </p>

        {session.error_details && (
          <p className="text-xs text-gray-500">
            Error: {session.error_details}
          </p>
        )}

        {retryError && (
          <p className="text-sm text-red-400" role="alert">
            {retryError}
          </p>
        )}

        <Button
          onClick={handleCnftRetry}
          disabled={retrying}
          className="bg-emerald text-white hover:bg-emerald-dark disabled:opacity-50"
        >
          {retrying ? "Retrying…" : "Retry cNFT Minting"}
        </Button>
      </div>
    );
  }

  if (session.status === "failed") {
    return (
      <div className="space-y-4 rounded-xl border border-red-500/30 bg-red-500/5 p-6">
        <div className="flex items-center gap-2">
          <Badge variant="destructive">
            Verification Failed
          </Badge>
        </div>

        <p className="text-sm text-gray-300">
          {session.error_details ??
            "The verification session has expired or a check failed."}
        </p>

        <Button
          onClick={onStartNew}
          className="bg-emerald text-white hover:bg-emerald-dark"
        >
          Start New Session
        </Button>
      </div>
    );
  }

  return null;
}
