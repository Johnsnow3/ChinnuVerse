"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, KeyRound, Loader2 } from "lucide-react";
import { AuthCardShell } from "@/components/auth/AuthCardShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { authConfigured } = useGuestLibrary();

  const [password, setPassword] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setErrorMsg("New password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPw) {
      setErrorMsg("Passwords do not match.");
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
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      toast({ title: "Password updated cleanly", tone: "success" });
      router.push("/profile");
    } catch {
      setErrorMsg("Unable to update password right now.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCardShell
      eyebrow="Password Recovery"
      title="Set New Password"
      subtitle="Choose a strong new password for your ChinnuVerse account."
      footer={
        <Link href="/auth/sign-in" className="text-gold hover:underline">
          Back to Sign In
        </Link>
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
            htmlFor="reset-password"
            className="block text-xs font-medium text-warm-white"
          >
            New password
          </label>
          <input
            id="reset-password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 characters"
            className="h-11 w-full rounded-xl border border-border-strong bg-midnight px-3.5 text-sm text-warm-white placeholder:text-muted-2 focus:border-cinema-red focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="reset-confirm"
            className="block text-xs font-medium text-warm-white"
          >
            Confirm new password
          </label>
          <input
            id="reset-confirm"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPw}
            onChange={(e) => setConfirmPw(e.target.value)}
            placeholder="Re-enter password"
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
            <KeyRound className="h-4 w-4" />
          )}
          {loading ? "Updating Password..." : "Update Password"}
        </Button>
      </form>
    </AuthCardShell>
  );
}
