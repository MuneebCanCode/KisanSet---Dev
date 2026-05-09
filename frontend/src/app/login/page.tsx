"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { useSupabase } from "@/components/providers/SupabaseProvider";
import { enableDemoMode } from "@/lib/demo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginPage() {
  const router = useRouter();
  const { supabase } = useSupabase();
  const configured = isSupabaseConfigured();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function handleEmailSignIn(e: React.FormEvent) {
    e.preventDefault();

    if (!supabase) {
      setError("Supabase is not configured. Add credentials to .env.local to enable authentication.");
      return;
    }

    if (!email.trim() || !password) {
      setError("Please enter both email and password.");
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (authError) {
        setError(authError.message);
        setLoading(false);
        return;
      }

      // On successful sign-in, upsert farmer record via the auth callback pattern
      // The proxy will handle redirecting to /profile if profile is incomplete
      router.push("/dashboard");
    } catch {
      setError("An unexpected error occurred. Please try again.");
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    if (!supabase) {
      setError("Supabase is not configured. Add credentials to .env.local to enable authentication.");
      return;
    }

    setError(null);
    setGoogleLoading(true);

    try {
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (authError) {
        setError(authError.message);
        setGoogleLoading(false);
      }
    } catch {
      setError("An unexpected error occurred. Please try again.");
      setGoogleLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0A0F0D] px-4">
      <div className="w-full max-w-sm space-y-8 text-center">
        {/* Branding */}
        <div className="space-y-2">
          <h1 className="text-4xl font-bold tracking-tight text-white">
            Kisan<span className="text-emerald">Set</span>
          </h1>
          <p className="text-sm text-gray-400">
            DePIN-powered agricultural credit for farmers
          </p>
        </div>

        {/* Sign in card */}
        <div className="rounded-xl border border-white/10 bg-white/5 p-8 backdrop-blur-sm">
          {!configured && (
            <div className="mb-4 rounded-lg border border-yellow-500/30 bg-yellow-500/10 p-3 text-left">
              <p className="text-xs font-medium text-yellow-400">Dev Mode</p>
              <p className="text-xs text-yellow-400/70">
                Supabase not configured. Add credentials to .env.local to enable auth.
              </p>
            </div>
          )}

          <h2 className="mb-6 text-lg font-medium text-white">Sign in</h2>

          {/* Email/Password Form */}
          <form onSubmit={handleEmailSignIn} className="space-y-4 text-left">
            <div className="space-y-2">
              <Label htmlFor="email" className="text-sm text-gray-300">
                Email
              </Label>
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
                autoComplete="email"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password" className="text-sm text-gray-300">
                Password
              </Label>
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
                autoComplete="current-password"
              />
            </div>

            <Button
              type="submit"
              disabled={loading || googleLoading}
              size="lg"
              className="w-full bg-emerald text-white hover:bg-emerald-dark disabled:opacity-50"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <Spinner />
                  Signing in…
                </span>
              ) : (
                "Sign in"
              )}
            </Button>
          </form>

          {/* Divider */}
          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-white/10" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-[#0A0F0D] px-2 text-gray-500">or</span>
            </div>
          </div>

          {/* Google Sign In */}
          <Button
            onClick={handleGoogleSignIn}
            disabled={loading || googleLoading}
            size="lg"
            variant="outline"
            className="w-full border-white/10 text-white hover:bg-white/5 disabled:opacity-50"
          >
            {googleLoading ? (
              <span className="flex items-center gap-2">
                <Spinner />
                Redirecting…
              </span>
            ) : (
              <span className="flex items-center gap-2">
                <GoogleIcon />
                Continue with Google
              </span>
            )}
          </Button>

          {/* Demo Mode */}
          <div className="relative my-4">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-white/10" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-[#0A0F0D] px-2 text-gray-500">demo</span>
            </div>
          </div>

          <Button
            onClick={() => {
              enableDemoMode();
              router.push("/dashboard");
            }}
            size="lg"
            variant="outline"
            className="w-full border-solana-purple/30 text-solana-purple hover:bg-solana-purple/10"
          >
            Enter Demo Mode
          </Button>

          {error && (
            <p className="mt-4 text-sm text-red-400" role="alert">
              {error}
            </p>
          )}

          {/* Sign up link */}
          <p className="mt-4 text-sm text-gray-400">
            Don&apos;t have an account?{" "}
            <Link href="/signup" className="text-emerald hover:underline">
              Sign up
            </Link>
          </p>
        </div>

        <p className="text-xs text-gray-500">
          Powered by Solana &amp; Supabase
        </p>
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24">
      <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
      <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}
