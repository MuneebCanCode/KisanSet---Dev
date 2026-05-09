"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

interface WalletFieldProps {
  currentWallet: string | null;
  onWalletChange: (address: string) => void;
}

export default function WalletField({ currentWallet, onWalletChange }: WalletFieldProps) {
  const [manualMode, setManualMode] = useState(false);
  const [manualAddress, setManualAddress] = useState(currentWallet ?? "");
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phantomAvailable, setPhantomAvailable] = useState(false);

  // Check if Phantom is installed
  useEffect(() => {
    const checkPhantom = () => {
      const provider = (window as Record<string, unknown>).solana as
        | { isPhantom?: boolean }
        | undefined;
      setPhantomAvailable(!!provider?.isPhantom);
    };

    // Check immediately and after a short delay (Phantom injects asynchronously)
    checkPhantom();
    const timer = setTimeout(checkPhantom, 500);
    return () => clearTimeout(timer);
  }, []);

  // Sync manual address when currentWallet changes externally
  useEffect(() => {
    if (currentWallet) setManualAddress(currentWallet);
  }, [currentWallet]);

  async function handleConnectPhantom() {
    setConnecting(true);
    setError(null);

    try {
      const provider = (window as Record<string, unknown>).solana as
        | { isPhantom?: boolean; connect: () => Promise<{ publicKey: { toString: () => string } }> }
        | undefined;

      if (!provider?.isPhantom) {
        setError("Phantom wallet not found. Please install it from phantom.app");
        setConnecting(false);
        return;
      }

      const response = await provider.connect();
      const address = response.publicKey.toString();
      onWalletChange(address);
      setManualAddress(address);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to connect wallet";
      setError(message);
    } finally {
      setConnecting(false);
    }
  }

  function handleManualSave() {
    const trimmed = manualAddress.trim();
    if (trimmed.length >= 32 && trimmed.length <= 44) {
      onWalletChange(trimmed);
    }
  }

  const isValidManual = manualAddress.trim().length >= 32 && manualAddress.trim().length <= 44;

  return (
    <div className="space-y-2">
      <Label className="text-sm font-medium text-gray-300">Wallet Address</Label>

      {!manualMode ? (
        <>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              onClick={handleConnectPhantom}
              disabled={connecting}
              className="bg-[rgba(153,69,255,0.15)] border border-[rgba(153,69,255,0.3)] text-white hover:bg-[rgba(153,69,255,0.25)] disabled:opacity-50"
            >
              {connecting ? (
                <span className="flex items-center gap-2">
                  <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Connecting…
                </span>
              ) : phantomAvailable ? (
                "Connect Phantom"
              ) : (
                "Connect Phantom"
              )}
            </Button>
          </div>

          {!phantomAvailable && (
            <p className="text-xs text-yellow-400">
              Phantom not detected.{" "}
              <a
                href="https://phantom.app"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-yellow-300"
              >
                Install Phantom
              </a>{" "}
              or enter your address manually below.
            </p>
          )}

          <button
            type="button"
            onClick={() => setManualMode(true)}
            className="text-xs text-solana-purple hover:underline"
          >
            Or enter wallet address manually
          </button>
        </>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <Input
              type="text"
              placeholder="Paste your Solana wallet address"
              value={manualAddress}
              onChange={(e) => setManualAddress(e.target.value)}
              className="bg-white/5 border-white/10 text-white placeholder:text-gray-500 font-mono text-sm"
            />
            <Button
              type="button"
              onClick={handleManualSave}
              disabled={!isValidManual}
              className="bg-solana-purple text-white hover:bg-solana-purple-dark disabled:opacity-50 shrink-0"
              size="sm"
            >
              Save
            </Button>
          </div>
          {manualAddress.trim().length > 0 && !isValidManual && (
            <p className="text-xs text-red-400">
              Solana addresses are 32–44 characters long
            </p>
          )}
          <button
            type="button"
            onClick={() => setManualMode(false)}
            className="text-xs text-gray-400 hover:underline"
          >
            Use Phantom wallet instead
          </button>
        </>
      )}

      {error && (
        <p className="text-xs text-red-400">{error}</p>
      )}

      {currentWallet && (
        <p className="text-xs text-gray-400 break-all">
          Connected: <span className="text-solana-purple font-mono">{currentWallet}</span>
        </p>
      )}
    </div>
  );
}
