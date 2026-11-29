"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Eye, EyeOff, Loader2, LogIn, Mail } from "lucide-react";
import { AuthCardShell } from "@/components/auth/AuthCardShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { sanitizeSafeNextPath } from "@/lib/library/merge";

function mapSignInError(message: string): { text: string; unconfirmed: boolean } {
  const lower = message.toLowerCase();
  if (lower.includes("email not confirmed")) {
    return {
      text: "Your email address is not verified yet. Check your inbox or resend the verification link.",
      unconfirmed: true,
    };
  }
  if (
    lower.includes("otp_expired") ||
    lower.includes("invalid or has expired") ||
    lower.includes("verification link expired") ||
    lower.includes("verification token expired")
  ) {
    return {
      text: "This verification link is invalid, expired, or has already been used. Try signing in below (your email may already be confirmed), or enter your email to resend a new verification link.",
      unconfirmed: true,
    };
  }
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return {
      text: "Too many sign-in attempts. Please wait a minute before trying again.",
      unconfirmed: false,
    };
  }
  if (lower.includes("invalid login credentials")) {
    return {
      text: "Invalid email or password. Double-check your credentials and try again.",
      unconfirmed: false,
    };
  }
  return { text: message, unconfirmed: false };
}

function SignInInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { authConfigured, syncAndMergeNow } = useGuestLibrary();

  const nextPath = sanitizeSafeNextPath(searchParams.get("next"), "/profile");
  const urlError = searchParams.get("error");
  const initialError = urlError ? mapSignInError(urlError) : null;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    initialError?.text ?? null
  );
  const [needsVerify, setNeedsVerify] = useState(
    initialError?.unconfirmed ?? false
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const rawHash = window.location.hash.replace(/^#/, "");
    if (!rawHash) return;
    const hashParams = new URLSearchParams(rawHash);
    const hashErr =
      hashParams.get("error_description") ||
      hashParams.get("error_code") ||
      hashParams.get("error");
    if (hashErr && !urlError) {
      const mapped = mapSignInError(hashErr);
      setErrorMsg(mapped.text);
      setNeedsVerify(mapped.unconfirmed);
    }
  }, [urlError]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = createSupabaseBrowserClient();
    if (!supabase || !authConfigured) {
      setErrorMsg("Supabase authentication is not configured yet.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setNeedsVerify(false);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        const mapped = mapSignInError(error.message);
        setErrorMsg(mapped.text);
        setNeedsVerify(mapped.unconfirmed);
        setLoading(false);
        return;
      }

      toast({ title: "Signed in to ChinnuVerse", tone: "success" });
      await syncAndMergeNow(false);
      router.push(nextPath);
      router.refresh();
    } catch {
      setErrorMsg("Unable to reach authentication service right now.");
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    if (!email.trim()) {
      setErrorMsg(
        "Enter your email address below first, then click Resend Verification Email."
      );
      return;
    }
    setResending(true);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
        },
      });
      if (error) {
        setErrorMsg(error.message);
      } else {
        toast({
          title: "Verification email sent",
          description: `Check ${email.trim()} to activate your account.`,
          tone: "success",
        });
      }
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthCardShell
      eyebrow="Account Access"
      title="Welcome Back"
      subtitle="Sign in to sync your watchlist, watched history, resume positions, and preferences."
      footer={
        <p>
          New to ChinnuVerse?{" "}
          <Link
            href="/auth/sign-up"
            className="font-semibold text-gold hover:underline"
          >
            Create an account
          </Link>
        </p>
      }
    >
      {errorMsg && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-xl border border-error/40 bg-error/10 p-3.5 text-xs text-warm-white"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-error" />
            <span>{errorMsg}</span>
          </div>
          {needsVerify && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={resending}
              onClick={handleResendVerification}
            >
              <Mail className="h-3.5 w-3.5" />
              {resending ? "Sending..." : "Resend Verification Email"}
            </Button>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="signin-email"
            className="block text-xs font-medium text-warm-white"
          >
            Email address
          </label>
          <input
            id="signin-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="h-11 w-full rounded-xl border border-border-strong bg-midnight px-3.5 text-sm text-warm-white placeholder:text-muted-2 focus:border-cinema-red focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="signin-password"
              className="block text-xs font-medium text-warm-white"
            >
              Password
            </label>
            <Link
              href="/auth/forgot-password"
              className="text-xs text-gold hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input
              id="signin-password"
              type={showPw ? "text" : "password"}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="h-11 w-full rounded-xl border border-border-strong bg-midnight px-3.5 pr-11 text-sm text-warm-white placeholder:text-muted-2 focus:border-cinema-red focus:outline-none"
            />
            <button
              type="button"
              aria-label={showPw ? "Hide password" : "Show password"}
              onClick={() => setShowPw((p) => !p)}
              className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:text-warm-white cursor-pointer"
            >
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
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
            <LogIn className="h-4 w-4" />
          )}
          {loading ? "Signing In..." : "Sign In"}
        </Button>

        <p className="text-center text-[11px] text-muted-2">
          Guest watchlists and resume progress on this browser merge cleanly once signed in.
        </p>
      </form>
    </AuthCardShell>
  );
}

export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <AuthCardShell
          eyebrow="Account Access"
          title="Welcome Back"
          subtitle="Loading sign-in form..."
        >
          <div className="h-44 animate-pulse rounded-xl bg-midnight" />
        </AuthCardShell>
      }
    >
      <SignInInner />
    </Suspense>
  );
}
