"use client";

import { useEffect, useState } from "react";
import { useSupabase } from "@/components/providers/SupabaseProvider";

type ConnectionState = "connected" | "reconnecting" | "disconnected";

export function ConnectionStatus() {
  const { supabase } = useSupabase();
  const [state, setState] = useState<ConnectionState>("disconnected");

  useEffect(() => {
    const channel = supabase.channel("connection-status");

    channel
      .on("system", { event: "*" }, (payload) => {
        const status = (payload as { extension?: string })?.extension;
        if (status === "postgres_changes") {
          setState("connected");
        }
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setState("connected");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setState("disconnected");
        } else if (status === "CLOSED") {
          setState("disconnected");
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  const config: Record<ConnectionState, { color: string; label: string }> = {
    connected: { color: "bg-emerald", label: "Connected" },
    reconnecting: { color: "bg-yellow-500", label: "Reconnecting" },
    disconnected: { color: "bg-red-500", label: "Disconnected" },
  };

  const { color, label } = config[state];

  return (
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className={`inline-block h-2 w-2 rounded-full ${color}`} />
      <span>{label}</span>
    </div>
  );
}
