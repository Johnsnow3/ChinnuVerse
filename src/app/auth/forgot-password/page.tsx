"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2, Mail } from "lucide-react";
import { AuthCardShell } from "@/components/auth/AuthCardShell";
import { Button } from "@/components/ui/Button";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const { authConfigured } = useGuestLibrary();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = createSupabaseBrowserClient();
    if (!supabase || !authConfigured) {
      setErrorMsg("Supabase authentication is not configured yet.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo: `${window.location.origin}/auth/callback?next=/auth/reset-password`,
        }
      );
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      setSent(true);
    } catch {
      setErrorMsg("Unable to send reset link right now.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCardShell
      eyebrow="Password Recovery"
      title="Forgot Password"
      subtitle="Enter your email address and we'll send a secure recovery link."
      footer={
        <Link href="/auth/sign-in" className="text-gold hover:underline">
          Back to Sign In
        </Link>
      }
    >
      {sent ? (
        <div className="space-y-3 rounded-2xl border border-success/35 bg-midnight p-5 text-center">
          <CheckCircle2 className="mx-auto h-7 w-7 text-success" />
          <p className="text-sm text-warm-white">
            If an account exists for <span className="font-semibold text-gold">{email.trim()}</span>, a recovery email is on its way.
          </p>
        </div>
      ) : (
        <>
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-error/40 bg-error/10 p-3.5 text-xs text-warm-white"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-error" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="forgot-email"
                className="block text-xs font-medium text-warm-white"
              >
                Email address
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="h-11 w-full rounded-xl border border-border-strong bg-midnight px-3.5 text-sm text-warm-white placeholder:text-muted-2 focus:border-cinema-red focus:outline-none"
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={loading}
              className="w-full"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Mail className="h-4 w-4" />
              )}
              {loading ? "Sending Link..." : "Send Reset Link"}
            </Button>
          </form>
        </>
      )}
    </AuthCardShell>
  );
}
