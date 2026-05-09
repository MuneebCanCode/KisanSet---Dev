import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Creates a Supabase server client wired to the Next.js middleware
 * request/response cookie jar. This allows the auth middleware to
 * read the session from incoming cookies and write refreshed tokens
 * back to the outgoing response.
 *
 * @param request  The incoming Next.js middleware request
 * @param response The outgoing Next.js middleware response
 * @returns A Supabase client bound to the middleware cookie context
 */
export function createMiddlewareClient(
  request: NextRequest,
  response: NextResponse
) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variables"
    );
  }

  return createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        // Write each cookie to the request (so downstream server components
        // see the updated values) and to the response (so the browser
        // receives the Set-Cookie headers).
        cookiesToSet.forEach(({ name, value, options }) => {
          request.cookies.set(name, value);
          response.cookies.set(name, value, options);
        });

        // Apply cache-control headers from the library to prevent CDNs
        // from caching responses that contain auth cookies.
        Object.entries(headers).forEach(([key, value]) => {
          response.headers.set(key, value);
        });
      },
    },
  });
}
