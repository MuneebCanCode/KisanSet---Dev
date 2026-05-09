import type { SupabaseClient, RealtimeChannel } from "@supabase/supabase-js";
import type { VerificationSession } from "@/lib/types";
import { apiUrl } from "@/lib/api";

/**
 * Subscribe to Realtime changes on a specific verification session.
 *
 * Uses Supabase Realtime postgres_changes filtered by session ID.
 * Includes exponential backoff reconnection (1s base, 30s max) and
 * a reconciliation fetch to `/api/session/{sessionId}` on reconnect.
 *
 * @returns An unsubscribe function to clean up the subscription.
 */
export function subscribeToSession(
  supabase: SupabaseClient,
  sessionId: string,
  callback: (session: VerificationSession) => void
): () => void {
  let channel: RealtimeChannel | null = null;
  let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempt = 0;
  let unsubscribed = false;

  const BASE_DELAY_MS = 1000;
  const MAX_DELAY_MS = 30000;

  function getBackoffDelay(): number {
    const delay = Math.min(
      BASE_DELAY_MS * Math.pow(2, reconnectAttempt),
      MAX_DELAY_MS
    );
    return delay;
  }

  /**
   * Fetch the current session state from the API to reconcile
   * any updates missed during a disconnection.
   */
  async function reconcile(): Promise<void> {
    try {
      const res = await fetch(apiUrl(`/api/session/${sessionId}`));
      if (res.ok) {
        const data = await res.json();
        if (data && !unsubscribed) {
          callback(data as VerificationSession);
        }
      }
    } catch {
      // Reconciliation is best-effort; the next Realtime update will catch up.
    }
  }

  function subscribe(): void {
    if (unsubscribed) return;

    channel = supabase
      .channel(`session-${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "verification_sessions",
          filter: `id=eq.${sessionId}`,
        },
        (payload) => {
          if (!unsubscribed && payload.new) {
            callback(payload.new as VerificationSession);
          }
        }
      )
      .subscribe((status) => {
        if (unsubscribed) return;

        if (status === "SUBSCRIBED") {
          // Reset reconnect counter on successful subscription
          reconnectAttempt = 0;
        }

        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          // Clean up the failed channel
          if (channel) {
            supabase.removeChannel(channel);
            channel = null;
          }

          // Schedule reconnection with exponential backoff
          const delay = getBackoffDelay();
          reconnectAttempt++;

          reconnectTimeout = setTimeout(() => {
            if (!unsubscribed) {
              // Reconcile missed updates on reconnect
              reconcile();
              subscribe();
            }
          }, delay);
        }
      });
  }

  // Start the initial subscription
  subscribe();

  // Return unsubscribe function
  return () => {
    unsubscribed = true;

    if (reconnectTimeout) {
      clearTimeout(reconnectTimeout);
      reconnectTimeout = null;
    }

    if (channel) {
      supabase.removeChannel(channel);
      channel = null;
    }
  };
}
