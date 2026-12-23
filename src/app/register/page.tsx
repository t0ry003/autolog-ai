"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Car,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface InviteStatus {
  loading: boolean;
  valid: boolean;
  reason?: string;
  displayName?: string;
  email?: string;
  defaultCarNickname?: string | null;
}

function RegisterFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() || "";

  const [invite, setInvite] = useState<InviteStatus>({
    loading: true,
    valid: false,
  });
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!token) {
      setInvite({ loading: false, valid: false, reason: "missing_token" });
      return;
    }

    fetch(`/api/auth/register?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        setInvite({
          loading: false,
          valid: Boolean(data.valid),
          reason: data.reason,
          displayName: data.displayName,
          email: data.email,
          defaultCarNickname: data.defaultCarNickname,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setInvite({ loading: false, valid: false, reason: "network_error" });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleActivate(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (password.length < 6) {
      setErrorMsg("Please choose a password with at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const payload = (await res.json()) as {
        ok?: boolean;
        email?: string;
        error?: string;
      };

      if (!res.ok || !payload.ok || !payload.email) {
        throw new Error(payload.error || "Could not activate account.");
      }

      const supabase = createClient();
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: payload.email,
        password,
      });
      if (signInErr) throw signInErr;

      await supabase.rpc("claim_my_family_slot");
      router.push("/");
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to activate account"
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (invite.loading) {
    return (
      <div className="rounded-2xl bg-zinc-900/85 border border-zinc-800/90 p-8 shadow-2xl text-center space-y-3">
        <Loader2 className="h-6 w-6 text-sky-400 animate-spin mx-auto" />
        <p className="text-xs text-zinc-400">
          Verifying your personal Miracol AutoLog AI invitation…
        </p>
      </div>
    );
  }

  if (!invite.valid) {
    const alreadyActive = invite.reason === "already_registered";
    return (
      <div className="rounded-2xl bg-zinc-900/85 border border-zinc-800/90 p-6 shadow-2xl space-y-4 text-center">
        <div className="mx-auto h-11 w-11 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center">
          {alreadyActive ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-400" />
          ) : (
            <ShieldAlert className="h-5 w-5 text-amber-400" />
          )}
        </div>
        <h1 className="text-base font-semibold">
          {alreadyActive
            ? `Account Already Active${
                invite.displayName ? ` (${invite.displayName})` : ""
              }`
            : "Private Registration Closed"}
        </h1>
        <p className="text-xs text-zinc-400 leading-relaxed">
          {alreadyActive
            ? "Your password has already been set. Sign in below with your email and password."
            : "Miracol AutoLog AI is strictly limited to 3 private accounts (Rareș, Claudiu, and Mirela). New accounts can only be activated from a fresh registration link inside the email digest."}
        </p>
        <Link
          href="/login"
          className="w-full rounded-xl bg-zinc-100 text-zinc-950 hover:bg-white font-medium text-sm py-2.5 px-4 inline-flex items-center justify-center gap-2 transition"
        >
          <span>Go to Sign In</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-zinc-900/85 border border-zinc-800/90 p-6 shadow-2xl backdrop-blur space-y-5">
      <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 p-3.5 flex items-start gap-3">
        <UserCheck className="h-5 w-5 text-sky-400 shrink-0 mt-0.5" />
        <div className="text-xs space-y-0.5">
          <p className="font-semibold text-zinc-100">
            Welcome, {invite.displayName}!
          </p>
          <p className="text-zinc-300">
            Choose your password to activate your account
            {invite.defaultCarNickname
              ? ` (opens ${invite.defaultCarNickname} by default)`
              : ""}
            .
          </p>
        </div>
      </div>

      <form onSubmit={handleActivate} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-zinc-400 mb-1.5">
            Account Email (Locked)
          </label>
          <div className="relative">
            <Mail className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="email"
              readOnly
              value={invite.email || ""}
              className="w-full rounded-xl bg-zinc-950/70 border border-zinc-800 pl-10 pr-3.5 py-2.5 text-sm text-zinc-300 font-mono cursor-not-allowed"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-300 mb-1.5">
            Choose Password
          </label>
          <div className="relative">
            <Lock className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-sky-400"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-300 mb-1.5">
            Confirm Password
          </label>
          <div className="relative">
            <Lock className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repeat password"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-sky-400"
            />
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl px-3.5 py-2.5 text-xs border bg-red-500/10 border-red-500/30 text-red-200">
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-zinc-100 text-zinc-950 hover:bg-white disabled:opacity-50 font-semibold text-sm py-2.5 px-4 flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <span>
            {submitting
              ? "Activating Account…"
              : `Activate ${invite.displayName}'s Account`}
          </span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col justify-center px-4 py-12 relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            "radial-gradient(640px 320px at 18% 0%, rgba(56,189,248,0.12), transparent 70%), radial-gradient(560px 320px at 85% 10%, rgba(52,211,153,0.09), transparent 70%)",
        }}
      />

      <div className="mx-auto w-full max-w-md">
        <div className="flex items-center gap-3 mb-7">
          <div className="h-11 w-11 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center shadow-lg">
            <Car className="h-5 w-5 text-sky-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-semibold tracking-tight">
                Miracol AutoLog AI
              </span>
              <span className="text-[11px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-300 border border-sky-500/25">
                Account Setup
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Rareș · Claudiu · Mirela (3 Private Accounts)
            </p>
          </div>
        </div>

        <Suspense
          fallback={
            <div className="rounded-2xl bg-zinc-900/85 border border-zinc-800/90 p-8 text-center text-xs text-zinc-400">
              Loading invitation…
            </div>
          }
        >
          <RegisterFormContent />
        </Suspense>
      </div>
    </div>
  );
}
