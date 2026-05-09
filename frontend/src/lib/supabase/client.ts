import { createBrowserClient as createSupabaseBrowserClient } from "@supabase/ssr";

/**
 * Returns true if Supabase environment variables are configured.
 */
export function isSupabaseConfigured(): boolean {
  return !!(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/**
 * Creates a Supabase client for use in browser (client) components.
 * Uses the anon key so all queries are subject to Row Level Security.
 * This client is used for SELECT-only operations and Realtime subscriptions.
 *
 * Returns null if Supabase credentials are not configured (dev mode without backend).
 */
export function createBrowserClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    console.warn(
      "[Supabase] Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY. " +
        "Supabase features will be unavailable."
    );
    return null;
  }

  return createSupabaseBrowserClient(supabaseUrl, supabaseAnonKey);
}
