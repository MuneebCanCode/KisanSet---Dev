"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { useSupabase } from "@/components/providers/SupabaseProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function SignUpPage() {
  const router = useRouter();
  const { supabase } = useSupabase();
  const configured = isSupabaseConfigured();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();

    if (!supabase) {
      setError("Supabase is not configured. Add credentials to .env.local to enable authentication.");
      return;
    }

    if (!email.trim() || !password) {
      setError("Please enter both email and password.");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const { error: authError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (authError) {
        setError(authError.message);
        setLoading(false);
        return;
      }

      // Supabase may require email confirmation depending on project settings.
      // Show success message and let user check their email.
      setSuccess(true);
      setLoading(false);
    } catch {
      setError("An unexpected error occurred. Please try again.");
      setLoading(false);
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

        {/* Sign up card */}
        <div className="rounded-xl border border-white/10 bg-white/5 p-8 backdrop-blur-sm">
          {!configured && (
            <div className="mb-4 rounded-lg border border-yellow-500/30 bg-yellow-500/10 p-3 text-left">
              <p className="text-xs font-medium text-yellow-400">Dev Mode</p>
              <p className="text-xs text-yellow-400/70">
                Supabase not configured. Add credentials to .env.local to enable auth.
              </p>
            </div>
          )}

          <h2 className="mb-6 text-lg font-medium text-white">Create account</h2>

          {success ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-emerald/30 bg-emerald/10 p-4">
                <p className="text-sm text-emerald">
                  Check your email for a confirmation link to complete your registration.
                </p>
              </div>
              <Button
                onClick={() => router.push("/login")}
                variant="outline"
                className="w-full border-white/10 text-white hover:bg-white/5"
              >
                Back to Sign in
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSignUp} className="space-y-4 text-left">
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
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
                  autoComplete="new-password"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-password" className="text-sm text-gray-300">
                  Confirm Password
                </Label>
                <Input
                  id="confirm-password"
                  type="password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="bg-white/5 border-white/10 text-white placeholder:text-gray-500"
                  autoComplete="new-password"
                />
              </div>

              {error && (
                <p className="text-sm text-red-400" role="alert">
                  {error}
                </p>
              )}

              <Button
                type="submit"
                disabled={loading}
                size="lg"
                className="w-full bg-emerald text-white hover:bg-emerald-dark disabled:opacity-50"
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Creating account…
                  </span>
                ) : (
                  "Create account"
                )}
              </Button>
            </form>
          )}

          {/* Sign in link */}
          {!success && (
            <p className="mt-4 text-sm text-gray-400">
              Already have an account?{" "}
              <Link href="/login" className="text-emerald hover:underline">
                Sign in
              </Link>
            </p>
          )}
        </div>

        <p className="text-xs text-gray-500">
          Powered by Solana &amp; Supabase
        </p>
      </div>
    </div>
  );
}
