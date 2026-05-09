import { apiUrl } from "./api";

/**
 * Get a fresh Supabase access token from the browser client.
 * Returns null if not authenticated.
 */
async function getAccessToken(): Promise<string | null> {
  // Dynamic import to avoid circular dependencies and SSR issues
  const { createBrowserClient } = await import("@/lib/supabase/client");
  const supabase = createBrowserClient();
  if (!supabase) return null;

  const { data } = await supabase.auth.getSession();
  if (data?.session?.access_token) return data.session.access_token;

  // Try refreshing
  const { data: refreshData } = await supabase.auth.refreshSession();
  return refreshData?.session?.access_token ?? null;
}

/**
 * Authenticated fetch wrapper. Automatically includes the Supabase JWT
 * in the Authorization header. Use this for all backend API calls.
 *
 * @param path - API path, e.g. "/api/profile"
 * @param options - Standard fetch options
 * @returns fetch Response
 */
export async function authFetch(
  path: string,
  options: RequestInit = {},
): Promise<Response> {
  const token = await getAccessToken();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> || {}),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  return fetch(apiUrl(path), {
    ...options,
    headers,
  });
}
