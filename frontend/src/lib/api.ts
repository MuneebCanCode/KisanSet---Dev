/**
 * API base URL for the backend server.
 * In development, the backend runs on http://localhost:4000.
 * In production, set NEXT_PUBLIC_API_URL to the backend's URL.
 */
export const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

/**
 * Helper to build a full API URL from a relative path.
 * @param path - The API path, e.g. "/api/profile"
 * @returns The full URL, e.g. "http://localhost:4000/api/profile"
 */
export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

/**
 * Authenticated fetch wrapper that includes the Supabase JWT token.
 * Falls back to regular fetch if no token is available (e.g., demo mode).
 */
export async function authFetch(
  path: string,
  options: RequestInit = {},
  accessToken?: string | null,
): Promise<Response> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> || {}),
  };

  if (accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }

  return fetch(apiUrl(path), {
    ...options,
    headers,
  });
}
