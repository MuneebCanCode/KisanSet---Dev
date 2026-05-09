"use client";

import { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { isDemoMode } from "@/lib/demo";

interface WalletBalanceCheckProps {
  premiumUsdc: number | null;
  children: (props: {
    sufficient: boolean;
    balance: number | null;
    walletConnected: boolean;
    loading: boolean;
  }) => React.ReactNode;
}

const USDC_DECIMALS = 6;

/**
 * Queries the farmer's USDC balance via @solana/spl-token getAccount().
 * Renders children with balance state so parent can disable confirm button.
 */
export default function WalletBalanceCheck({
  premiumUsdc,
  children,
}: WalletBalanceCheckProps) {
  const { connection } = useConnection();
  const { publicKey, connected } = useWallet();
  const [balance, setBalance] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isDemoMode()) {
      // Demo mode: simulate 1000 USDC balance
      setBalance(1000);
      setLoading(false);
      return;
    }

    if (!connected || !publicKey) {
      setBalance(null);
      return;
    }

    let cancelled = false;
    setLoading(true);

    async function fetchBalance() {
      try {
        const usdcMint = new PublicKey(
          process.env.NEXT_PUBLIC_USDC_MINT ??
            "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU" // devnet USDC
        );

        // Derive the ATA address
        const { getAssociatedTokenAddress } = await import(
          "@solana/spl-token"
        );
        const ata = await getAssociatedTokenAddress(usdcMint, publicKey!);

        // Fetch account info
        const accountInfo = await connection.getAccountInfo(ata);
        if (!accountInfo) {
          if (!cancelled) {
            setBalance(0);
            setLoading(false);
          }
          return;
        }

        // Parse token account data (offset 64 for amount, 8 bytes LE)
        const data = accountInfo.data;
        const amount = data.readBigUInt64LE(64);
        if (!cancelled) {
          setBalance(Number(amount) / 10 ** USDC_DECIMALS);
        }
      } catch {
        if (!cancelled) setBalance(0);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchBalance();
    return () => {
      cancelled = true;
    };
  }, [connected, publicKey, connection]);

  const sufficient =
    premiumUsdc != null && balance != null && balance >= premiumUsdc;

  return (
    <>
      {children({
        sufficient,
        balance,
        walletConnected: connected || isDemoMode(),
        loading,
      })}
    </>
  );
}
