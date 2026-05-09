import { type NextRequest, NextResponse } from "next/server";
import { createMiddlewareClient } from "@/lib/supabase/middleware";

/**
 * Public routes that do not require authentication.
 */
const PUBLIC_PATHS = [
  "/login",
  "/signup",
  "/auth/callback",
  "/api/health",
];

/**
 * Static asset prefixes that should be excluded from proxy processing.
 */
const STATIC_PREFIXES = [
  "/_next",
  "/icons",
  "/manifest.json",
  "/sw.js",
];

function isPublicRoute(pathname: string): boolean {
  // Check exact public paths
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return true;
  }

  // Check static asset prefixes
  if (STATIC_PREFIXES.some((p) => pathname.startsWith(p))) {
    return true;
  }

  return false;
}

function isProtectedRoute(pathname: string): boolean {
  const protectedPrefixes = ["/dashboard", "/profile", "/mobile", "/api"];
  return protectedPrefixes.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip auth for public and static routes
  if (isPublicRoute(pathname)) {
    return NextResponse.next();
  }

  // Only protect specific route prefixes
  if (!isProtectedRoute(pathname)) {
    return NextResponse.next();
  }

  // Skip auth entirely if Supabase is not configured (dev mode without backend)
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.next();
  }

  // Create a response to pass to the middleware client
  const response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createMiddlewareClient(request, response);

  // Check authentication
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("redirectTo", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Profile completion gate: if the user is trying to access /dashboard,
  // check if their profile is complete. If not, redirect to /profile.
  // Don't redirect if already on /profile or hitting API routes.
  if (
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/")
  ) {
    const { data: farmer } = await supabase
      .from("farmers")
      .select("profile_complete")
      .eq("gmail_id", user.email)
      .single();

    if (farmer && farmer.profile_complete === false) {
      const profileUrl = request.nextUrl.clone();
      profileUrl.pathname = "/profile";
      return NextResponse.redirect(profileUrl);
    }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, sitemap.xml, robots.txt (metadata files)
     * - Static assets (images, fonts, etc.)
     */
    "/((?!_next/static|_next/image|favicon\\.ico|sitemap\\.xml|robots\\.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|ttf|eot)$).*)",
  ],
};
