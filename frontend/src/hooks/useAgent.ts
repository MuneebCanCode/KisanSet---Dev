"use client";
import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/auth-fetch";
import type { Agent } from "@/lib/types";

export function useAgent() {
  const [agent, setAgent] = useState<Agent | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAgent = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await authFetch("/api/agent/me");
      if (res.ok) {
        setAgent(await res.json());
        setError(null);
      } else if (res.status === 404) {
        // Not registered as an agent
        setAgent(null);
        setError(null);
      } else if (res.status === 403) {
        // Not authenticated
        setAgent(null);
        setError(null);
      } else {
        setError("Failed to fetch agent profile");
      }
    } catch {
      setError("Network error");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { fetchAgent(); }, [fetchAgent]);

  return { agent, isLoading, error, refetch: fetchAgent };
}
