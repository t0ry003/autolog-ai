"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeIconButton } from "@/components/ThemeProvider";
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
  const [showPass, setShowPass] = useState(false);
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
      <div className="apple-card p-8 text-center space-y-3">
        <Loader2 className="h-6 w-6 text-[var(--accent)] animate-spin mx-auto" />
        <p className="text-xs text-[var(--label-2)]">Verifying your personal link…</p>
      </div>
    );
  }

  if (!invite.valid) {
    const alreadyActive = invite.reason === "already_registered";
    return (
      <div className="apple-card p-6 space-y-4 text-center">
        <div
          className={`mx-auto h-12 w-12 rounded-2xl flex items-center justify-center ${
            alreadyActive ? "apple-status-ok" : "apple-status-warn"
          }`}
        >
          {alreadyActive ? (
            <CheckCircle2 className="h-5 w-5" />
          ) : (
            <ShieldAlert className="h-5 w-5" />
          )}
        </div>
        <h2 className="text-base font-semibold text-[var(--label)]">
          {alreadyActive
            ? `Account Ready${invite.displayName ? ` (${invite.displayName})` : ""}`
            : "Private Registration Closed"}
        </h2>
        <p className="text-xs text-[var(--label-2)] leading-relaxed">
          {alreadyActive
            ? "Your password is already set. Sign in with your email and password."
            : "Access is strictly limited to 3 private accounts (Rareș, Claudiu, and Mirela)."}
        </p>
        <Link
          href="/login"
          className="apple-btn-primary w-full h-[46px] text-sm inline-flex items-center justify-center gap-2"
        >
          <span>Go to Sign In</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="apple-card p-4 flex items-center gap-3">
        <div className="h-10 w-10 rounded-2xl bg-[var(--accent-soft)] flex items-center justify-center shrink-0">
          <UserCheck className="h-5 w-5 text-[var(--accent)]" />
        </div>
        <div className="text-xs space-y-0.5">
          <p className="font-semibold text-[var(--label)]">
            Welcome, {invite.displayName}
          </p>
          <p className="text-[var(--label-2)]">
            Create your password
            {invite.defaultCarNickname
              ? ` · opens ${invite.defaultCarNickname} first`
              : ""}
          </p>
        </div>
      </div>

      <form onSubmit={handleActivate} className="space-y-4">
        <div className="apple-card overflow-hidden">
          <div
            className="flex items-center gap-3 px-4 h-[50px] border-b opacity-70"
            style={{ borderColor: "var(--separator)" }}
          >
            <Mail className="h-4 w-4 text-[var(--label-3)] shrink-0" />
            <span className="text-sm text-[var(--label-2)] font-mono truncate">
              {invite.email}
            </span>
          </div>

          <div
            className="flex items-center gap-3 px-4 h-[50px] border-b focus-within:bg-[var(--surface-hover)] transition"
            style={{ borderColor: "var(--separator)" }}
          >
            <Lock className="h-4 w-4 text-[var(--label-3)] shrink-0" />
            <input
              type={showPass ? "text" : "password"}
              required
              minLength={6}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="New password (min 6 chars)"
              aria-label="New password"
              className="w-full bg-transparent text-base sm:text-sm text-[var(--label)] placeholder:text-[var(--label-3)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPass((v) => !v)}
              aria-label={showPass ? "Hide password" : "Show password"}
              className="h-8 w-8 rounded-full hover:bg-[var(--surface-2)] flex items-center justify-center text-[var(--label-3)] cursor-pointer shrink-0 transition"
            >
              {showPass ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-3 px-4 h-[50px] focus-within:bg-[var(--surface-hover)] transition">
            <Lock className="h-4 w-4 text-[var(--label-3)] shrink-0" />
            <input
              type={showPass ? "text" : "password"}
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm password"
              aria-label="Confirm password"
              className="w-full bg-transparent text-base sm:text-sm text-[var(--label)] placeholder:text-[var(--label-3)] focus:outline-none"
            />
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="apple-status-bad rounded-2xl px-4 py-3 text-xs font-medium text-center"
          >
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="apple-btn-primary w-full h-[50px] text-[15px] flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer shadow-sm"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Activating…</span>
            </>
          ) : (
            <>
              <span>Activate Account</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--label)] flex flex-col items-center justify-center px-5 py-12 relative">
      <div className="fixed top-4 right-4 z-10 safe-pt">
        <ThemeIconButton />
      </div>

      <div className="w-full max-w-[380px] anim-enter space-y-7">
        <div className="flex flex-col items-center text-center space-y-3">
          <BrandLogo className="h-14 w-14" />
          <div className="space-y-1">
            <h1 className="text-[22px] font-bold tracking-tight text-[var(--label)]">
              Account Setup
            </h1>
            <p className="text-xs text-[var(--label-2)]">
              Miracol AutoLog · Private 3-Car Vault
            </p>
          </div>
        </div>

        <Suspense
          fallback={
            <div className="apple-card p-8 text-center text-xs text-[var(--label-2)]">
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
