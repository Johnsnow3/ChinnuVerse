"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  UserPlus,
} from "lucide-react";
import { AuthCardShell } from "@/components/auth/AuthCardShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function SignUpPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { authConfigured, syncAndMergeNow } = useGuestLibrary();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verificationPendingEmail, setVerificationPendingEmail] = useState<
    string | null
  >(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setErrorMsg("Password must be at least 8 characters long.");
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase || !authConfigured) {
      setErrorMsg("Supabase authentication is not configured yet.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            display_name: displayName.trim() || email.trim().split("@")[0],
          },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/profile`,
        },
      });

      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes("already registered") || lower.includes("exists")) {
          setErrorMsg(
            "An account with this email already exists. Try signing in instead."
          );
        } else if (lower.includes("rate limit")) {
          setErrorMsg("Too many sign-up attempts. Please wait a minute.");
        } else {
          setErrorMsg(error.message);
        }
        return;
      }

      if (data.user && data.session) {
        toast({ title: "Account created!", tone: "success" });
        await syncAndMergeNow(false);
        router.push("/profile");
        router.refresh();
        return;
      }

      setVerificationPendingEmail(email.trim());
    } catch {
      setErrorMsg("Unable to create account right now.");
    } finally {
      setLoading(false);
    }
  };

  if (verificationPendingEmail) {
    return (
      <AuthCardShell
        eyebrow="Verify Your Email"
        title="Check Your Inbox"
        subtitle="One quick confirmation step completes your ChinnuVerse account."
      >
        <div className="space-y-4 rounded-2xl border border-success/35 bg-midnight p-5 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-success" />
          <p className="text-sm text-warm-white">
            We sent a verification link to{" "}
            <span className="font-semibold text-gold">
              {verificationPendingEmail}
            </span>
            .
          </p>
          <p className="text-xs text-muted">
            Once confirmed, your local guest watchlist and continue-watching progress will merge automatically when you sign in.
          </p>
          <Link
            href="/auth/sign-in"
            className="inline-flex h-10 items-center justify-center rounded-full bg-cinema-red px-5 text-sm font-medium text-warm-white"
          >
            Continue to Sign In
          </Link>
        </div>
      </AuthCardShell>
    );
  }

  return (
    <AuthCardShell
      eyebrow="Join ChinnuVerse"
      title="Create Account"
      subtitle="Sync your saved movies, episodes, and playback resume progress across all your devices."
      footer={
        <p>
          Already have an account?{" "}
          <Link
            href="/auth/sign-in"
            className="font-semibold text-gold hover:underline"
          >
            Sign in
          </Link>
        </p>
      }
    >
      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-error/40 bg-error/10 p-3.5 text-xs text-warm-white"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-error" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="signup-name"
            className="block text-xs font-medium text-warm-white"
          >
            Display name
          </label>
          <input
            id="signup-name"
            type="text"
            required
            maxLength={60}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Your cinema name"
            className="h-11 w-full rounded-xl border border-border-strong bg-midnight px-3.5 text-sm text-warm-white placeholder:text-muted-2 focus:border-cinema-red focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="signup-email"
            className="block text-xs font-medium text-warm-white"
          >
            Email address
          </label>
          <input
            id="signup-email"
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
          <label
            htmlFor="signup-password"
            className="block text-xs font-medium text-warm-white"
          >
            Password (minimum 8 characters)
          </label>
          <div className="relative">
            <input
              id="signup-password"
              type={showPw ? "text" : "password"}
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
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
            <UserPlus className="h-4 w-4" />
          )}
          {loading ? "Creating Account..." : "Create Account"}
        </Button>
      </form>
    </AuthCardShell>
  );
}
