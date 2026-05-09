import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/dashboard";

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.redirect(`${origin}/login?error=config`);
  }

  // In Next.js 16, cookies() is async and must be awaited
  const cookieStore = await cookies();

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          cookieStore.set(name, value, options);
        });
      },
    },
  });

  const { error: exchangeError } =
    await supabase.auth.exchangeCodeForSession(code);

  if (exchangeError) {
    console.error("Auth callback exchange error:", exchangeError.message);
    return NextResponse.redirect(`${origin}/login?error=exchange_failed`);
  }

  // Get the authenticated user's email
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user?.email) {
    console.error("Auth callback user error:", userError?.message);
    return NextResponse.redirect(`${origin}/login?error=user_fetch_failed`);
  }

  // Upsert the farmer record using the service role client (bypasses RLS)
  const serviceClient = createServiceRoleClient();
  const { error: upsertError } = await serviceClient
    .from("farmers")
    .upsert(
      { gmail_id: user.email },
      { onConflict: "gmail_id" }
    );

  if (upsertError) {
    console.error("Auth callback upsert error:", upsertError.message);
    // Still redirect to dashboard — the farmer record may already exist
  }

  // Check if user is an agent
  const { data: agentRecord } = await serviceClient
    .from("agents")
    .select("status")
    .eq("gmail_id", user.email)
    .maybeSingle();

  if (agentRecord) {
    if (agentRecord.status === "approved") {
      return NextResponse.redirect(`${origin}/agent/dashboard`);
    }
    return NextResponse.redirect(`${origin}/agent/status`);
  }

  // Redirect to /dashboard. The middleware handles profile completeness check.
  return NextResponse.redirect(`${origin}${next}`);
}
