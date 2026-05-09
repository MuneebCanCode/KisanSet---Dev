"use client";

import { useCallback, useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Transaction } from "@solana/web3.js";
import { motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TokenPriceDisplay, TransactionLink } from "@/components/dashboard/HarvestShared";
import WalletBalanceCheck from "@/components/dashboard/WalletBalanceCheck";
import { isDemoMode } from "@/lib/demo";
import { authFetch } from "@/lib/auth-fetch";
import type { HarvestOffering } from "@/lib/types";

interface TokenPurchaseFormProps {
  offering: HarvestOffering;
  onPurchaseComplete?: () => void;
}

function generateUUID(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

type PurchaseState =
  | "idle"
  | "submitting"
  | "signing"
  | "confirming"
  | "success"
  | "failed";

/**
 * Token purchase form with quantity input, cost calculation,
 * USDC balance check, idempotency key, countdown timer, and wallet signing.
 */
export default function TokenPurchaseForm({
  offering,
  onPurchaseComplete,
}: TokenPurchaseFormProps) {
  const { signTransaction, publicKey, connected } = useWallet();

  const [quantity, setQuantity] = useState(1);
  const [state, setState] = useState<PurchaseState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [txSignature, setTxSignature] = useState<string | null>(null);
  const [idempotencyKey] = useState(() => generateUUID());
  const [purchaseExpiresAt, setPurchaseExpiresAt] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<string | null>(null);

  const maxTokens = offering.total_token_supply - offering.tokens_sold;
  const totalCost = quantity * offering.token_price_usdc;

  // Countdown timer for purchase expiry
  useEffect(() => {
    if (!purchaseExpiresAt) {
      setCountdown(null);
      return;
    }

    const interval = setInterval(() => {
      const remaining = new Date(purchaseExpiresAt).getTime() - Date.now();
      if (remaining <= 0) {
        setCountdown("Expired");
        setState("failed");
        setError("Purchase expired. Please try again.");
        clearInterval(interval);
        return;
      }
      const mins = Math.floor(remaining / 60000);
      const secs = Math.floor((remaining % 60000) / 1000);
      setCountdown(`${mins}:${secs.toString().padStart(2, "0")}`);
    }, 1000);

    return () => clearInterval(interval);
  }, [purchaseExpiresAt]);

  const handlePurchase = useCallback(async () => {
    setError(null);
    setState("submitting");

    try {
      // Demo mode: simulate the full flow
      if (isDemoMode()) {
        await new Promise((r) => setTimeout(r, 2000));
        setTxSignature("DemoTx" + generateUUID().slice(0, 20));
        setState("success");
        onPurchaseComplete?.();
        return;
      }

      if (!signTransaction || !publicKey) {
        setError("Wallet does not support transaction signing");
        setState("idle");
        return;
      }

      // Step 1: Request unsigned transaction from backend
      const purchaseRes = await authFetch("/api/harvest/purchase", {
        method: "POST",
        body: JSON.stringify({
          offering_id: offering.id,
          token_quantity: quantity,
          idempotency_key: idempotencyKey,
          investor_wallet_address: publicKey.toBase58(),
        }),
      });

      if (!purchaseRes.ok) {
        const body = await purchaseRes.json().catch(() => ({}));
        if (body.code === "OFFERING_SETTLED") {
          throw new Error(
            "This offering has entered settlement. Purchases are no longer accepted.",
          );
        }
        if (purchaseRes.status === 409) {
          throw new Error(
            body.error ?? "Insufficient tokens available for this purchase.",
          );
        }
        if (purchaseRes.status === 429) {
          throw new Error(
            body.error ?? "Too many pending purchases. Please wait and try again.",
          );
        }
        throw new Error(body.error ?? `Purchase failed (${purchaseRes.status})`);
      }

      const { unsigned_transaction, purchase_id, purchase_expires_at } =
        await purchaseRes.json();

      setPurchaseExpiresAt(purchase_expires_at);
      setState("signing");

      // Step 2: Sign the transaction
      const txBuffer = Buffer.from(unsigned_transaction, "base64");
      const tx = Transaction.from(txBuffer);

      let signedTx: Transaction;
      try {
        signedTx = await signTransaction(tx);
      } catch {
        setError("Transaction cancelled by user");
        setState("idle");
        return;
      }

      setState("confirming");

      // Step 3: Submit signed tx to Solana via the connection
      const { useConnection } = await import("@solana/wallet-adapter-react");
      // Submit via serialized tx to backend confirm endpoint
      const serialized = signedTx.serialize().toString("base64");

      // Step 4: Confirm the purchase
      const confirmRes = await authFetch("/api/harvest/purchase/confirm", {
        method: "POST",
        body: JSON.stringify({
          purchase_id,
          tx_signature: serialized,
          idempotency_key: idempotencyKey,
        }),
      });

      if (!confirmRes.ok) {
        const body = await confirmRes.json().catch(() => ({}));
        if (body.code === "OFFERING_SETTLED") {
          throw new Error(
            "This offering has entered settlement. Your purchase could not be confirmed.",
          );
        }
        throw new Error(
          body.error ?? `Confirmation failed (${confirmRes.status})`,
        );
      }

      const confirmed = await confirmRes.json();
      setTxSignature(confirmed.purchase?.tx_signature ?? serialized);
      setState("success");
      onPurchaseComplete?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "An unexpected error occurred",
      );
      setState("failed");
    }
  }, [
    offering,
    quantity,
    idempotencyKey,
    signTransaction,
    publicKey,
    onPurchaseComplete,
  ]);

  if (state === "success") {
    return (
      <Card className="border-emerald-500/20 bg-emerald-500/5">
        <CardContent className="py-8 text-center space-y-3">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 200 }}
            className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald/20"
          >
            <span className="text-3xl">✓</span>
          </motion.div>
          <p className="text-lg font-medium text-emerald">
            Tokens Purchased Successfully
          </p>
          <p className="text-sm text-gray-400">
            You purchased {quantity} token{quantity !== 1 ? "s" : ""} for{" "}
            {totalCost.toFixed(4)} USDC.
          </p>
          {txSignature && <TransactionLink txSignature={txSignature} />}
        </CardContent>
      </Card>
    );
  }

  const isProcessing = state !== "idle" && state !== "failed";

  return (
    <Card className="border-white/10 bg-white/5">
      <CardHeader>
        <CardTitle className="text-white">Buy Tokens</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <TokenPriceDisplay
          priceUsdc={offering.token_price_usdc}
          showDisclaimer
        />

        {/* Quantity input */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-300">
            Token Quantity
          </label>
          <Input
            type="number"
            min={1}
            max={maxTokens}
            value={quantity}
            onChange={(e) =>
              setQuantity(
                Math.max(1, Math.min(maxTokens, parseInt(e.target.value) || 1)),
              )
            }
            className="border-white/10 bg-white/5 text-white"
            disabled={isProcessing}
            aria-label="Number of tokens to purchase"
          />
          <p className="text-xs text-gray-500">
            {maxTokens.toLocaleString()} tokens available
          </p>
        </div>

        {/* Cost calculation */}
        <div className="rounded-lg border border-white/10 bg-white/5 p-3 space-y-1">
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-400">Total Cost</span>
            <span className="text-white font-medium">
              {totalCost.toFixed(4)} USDC
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-gray-500">
            <span>
              {quantity} × {offering.token_price_usdc.toFixed(4)} USDC
            </span>
          </div>
        </div>

        {/* Countdown timer */}
        {countdown && state === "signing" && (
          <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/10 p-3 text-center">
            <p className="text-sm text-yellow-400">
              Sign within: <span className="font-mono font-bold">{countdown}</span>
            </p>
            <p className="text-xs text-yellow-400/70">
              Transaction expires if not signed in time
            </p>
          </div>
        )}

        {/* Status indicator */}
        {state === "confirming" && (
          <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 p-3 text-center">
            <p className="text-sm text-blue-400">
              Confirming transaction on Solana…
            </p>
          </div>
        )}

        {/* Balance check + confirm */}
        <WalletBalanceCheck premiumUsdc={totalCost}>
          {({ sufficient, balance, walletConnected, loading: balLoading }) => (
            <div className="space-y-3">
              {walletConnected && balance != null && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-400">Wallet Balance</span>
                  <span className={sufficient ? "text-emerald" : "text-red-400"}>
                    {balance.toFixed(2)} USDC
                  </span>
                </div>
              )}

              {!walletConnected && !isDemoMode() && (
                <p className="text-sm text-yellow-400">
                  Connect your wallet to purchase tokens
                </p>
              )}

              {walletConnected && !sufficient && !balLoading && (
                <p className="text-sm text-red-400">
                  Insufficient USDC balance for this purchase
                </p>
              )}

              {error && (
                <p className="text-sm text-red-400" role="alert">
                  {error}
                </p>
              )}

              <Button
                onClick={handlePurchase}
                disabled={
                  isProcessing ||
                  maxTokens === 0 ||
                  (!walletConnected && !isDemoMode()) ||
                  (!sufficient && !isDemoMode()) ||
                  balLoading
                }
                className="w-full bg-emerald text-white hover:bg-emerald-dark disabled:opacity-50"
                size="lg"
              >
                {isProcessing ? (
                  <span className="flex items-center gap-2">
                    <svg
                      className="h-4 w-4 animate-spin"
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
                    {state === "submitting"
                      ? "Reserving tokens…"
                      : state === "signing"
                        ? "Waiting for signature…"
                        : "Confirming…"}
                  </span>
                ) : state === "failed" ? (
                  "Try Again"
                ) : (
                  `Buy ${quantity} Token${quantity !== 1 ? "s" : ""} — ${totalCost.toFixed(4)} USDC`
                )}
              </Button>
            </div>
          )}
        </WalletBalanceCheck>
      </CardContent>
    </Card>
  );
}
