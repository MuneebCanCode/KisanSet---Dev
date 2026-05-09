"use client";

import { useState, useEffect, useCallback } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Button } from "@/components/ui/button";

/**
 * Phantom wallet connect button that works by directly calling
 * window.solana.connect() as a fallback when the Solana wallet
 * adapter's auto-detection doesn't trigger.
 */
export default function PhantomConnectButton() {
  const { publicKey, connected, select, wallets, connect, disconnect } = useWallet();
  const [directAddress, setDirectAddress] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  // If wallet adapter connected, use that
  useEffect(() => {
    if (connected && publicKey) {
      setDirectAddress(null); // adapter is handling it
    }
  }, [connected, publicKey]);

  const handleConnect = useCallback(async () => {
    setConnecting(true);

    try {
      // First try the wallet adapter approach
      const phantomWallet = wallets.find(
        (w) => w.adapter.name === "Phantom"
      );
      if (phantomWallet) {
        select(phantomWallet.adapter.name);
        await connect();
        setConnecting(false);
        return;
      }

      // Fallback: direct Phantom API
      const provider = (window as Record<string, unknown>).solana as
        | { isPhantom?: boolean; connect: () => Promise<{ publicKey: { toString: () => string } }> }
        | undefined;

      if (provider?.isPhantom) {
        const response = await provider.connect();
        setDirectAddress(response.publicKey.toString());
      } else {
        window.open("https://phantom.app", "_blank");
      }
    } catch (err) {
      console.error("Wallet connect error:", err);
    } finally {
      setConnecting(false);
    }
  }, [wallets, select, connect]);

  const handleDisconnect = useCallback(async () => {
    if (connected) {
      await disconnect();
    }
    setDirectAddress(null);
  }, [connected, disconnect]);

  const displayAddress = connected && publicKey
    ? publicKey.toBase58()
    : directAddress;

  if (displayAddress) {
    const short = `${displayAddress.slice(0, 4)}...${displayAddress.slice(-4)}`;
    return (
      <Button
        onClick={handleDisconnect}
        variant="outline"
        className="border-solana-purple/30 bg-solana-purple/10 text-white hover:bg-solana-purple/20 font-mono text-sm"
      >
        {short}
      </Button>
    );
  }

  return (
    <Button
      onClick={handleConnect}
      disabled={connecting}
      className="bg-solana-purple text-white hover:bg-solana-purple-dark disabled:opacity-50"
    >
      {connecting ? "Connecting…" : "Select Wallet"}
    </Button>
  );
}
