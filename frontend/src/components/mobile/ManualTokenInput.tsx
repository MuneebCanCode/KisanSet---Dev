"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface ManualTokenInputProps {
  onTokenSubmit: (token: string) => void;
  disabled?: boolean;
}

/**
 * Fallback text input for entering the session token manually
 * when camera access is denied or unavailable.
 */
export function ManualTokenInput({
  onTokenSubmit,
  disabled = false,
}: ManualTokenInputProps) {
  const [token, setToken] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = token.trim();
    if (trimmed.length > 0) {
      onTokenSubmit(trimmed);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <label
        htmlFor="manual-token"
        className="text-sm font-medium text-muted-foreground"
      >
        Or enter the session token manually:
      </label>
      <div className="flex gap-2">
        <Input
          id="manual-token"
          type="text"
          placeholder="Paste session token here"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          disabled={disabled}
          className="flex-1"
          autoComplete="off"
        />
        <Button
          type="submit"
          disabled={disabled || token.trim().length === 0}
          size="default"
        >
          Connect
        </Button>
      </div>
    </form>
  );
}
