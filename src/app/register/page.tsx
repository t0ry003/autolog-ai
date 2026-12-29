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
      <div className="app-surface rounded-3xl p-8 text-center space-y-3">
        <Loader2 className="h-6 w-6 text-sky-400 animate-spin mx-auto" />
        <p className="text-xs text-zinc-400">Verifying your personal link…</p>
      </div>
    );
  }

  if (!invite.valid) {
    const alreadyActive = invite.reason === "already_registered";
    return (
      <div className="app-surface rounded-3xl p-6 space-y-4 text-center">
        <div
          className={`mx-auto h-12 w-12 rounded-2xl flex items-center justify-center ring-1 ${
            alreadyActive
              ? "bg-emerald-500/10 ring-emerald-400/25"
              : "bg-amber-500/10 ring-amber-400/25"
          }`}
        >
          {alreadyActive ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-400" />
          ) : (
            <ShieldAlert className="h-5 w-5 text-amber-400" />
          )}
        </div>
        <h2 className="text-base font-semibold text-white">
          {alreadyActive
            ? `Account Ready${invite.displayName ? ` (${invite.displayName})` : ""}`
            : "Private Registration Closed"}
        </h2>
        <p className="text-xs text-zinc-400 leading-relaxed">
          {alreadyActive
            ? "Your password is already set. Sign in with your email and password."
            : "Access is strictly limited to 3 private accounts (Rareș, Claudiu, and Mirela)."}
        </p>
        <Link
          href="/login"
          className="w-full h-[46px] rounded-full bg-zinc-100 hover:bg-white text-[#060709] font-semibold text-sm inline-flex items-center justify-center gap-2 transition"
        >
          <span>Go to Sign In</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="app-surface rounded-3xl p-4 flex items-center gap-3">
        <div className="h-10 w-10 rounded-2xl bg-sky-500/12 ring-1 ring-sky-400/25 flex items-center justify-center shrink-0">
          <UserCheck className="h-5 w-5 text-sky-400" />
        </div>
        <div className="text-xs space-y-0.5">
          <p className="font-semibold text-white">
            Welcome, {invite.displayName}
          </p>
          <p className="text-zinc-400">
            Create your password
            {invite.defaultCarNickname
              ? ` · opens ${invite.defaultCarNickname} first`
              : ""}
          </p>
        </div>
      </div>

      <form onSubmit={handleActivate} className="space-y-4">
        <div className="app-surface rounded-3xl overflow-hidden divide-y divide-white/[0.06]">
          <div className="flex items-center gap-3 px-4 h-[52px] opacity-70">
            <Mail className="h-4 w-4 text-zinc-500 shrink-0" />
            <span className="text-sm text-zinc-300 font-mono truncate">
              {invite.email}
            </span>
          </div>

          <div className="flex items-center gap-3 px-4 h-[52px] focus-within:bg-white/[0.03] transition">
            <Lock className="h-4 w-4 text-zinc-500 shrink-0" />
            <input
              type={showPass ? "text" : "password"}
              required
              minLength={6}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="New password (min 6 chars)"
              aria-label="New password"
              className="w-full bg-transparent text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPass((v) => !v)}
              aria-label={showPass ? "Hide password" : "Show password"}
              className="h-8 w-8 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-zinc-500 hover:text-zinc-200 cursor-pointer shrink-0 transition"
            >
              {showPass ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-3 px-4 h-[52px] focus-within:bg-white/[0.03] transition">
            <Lock className="h-4 w-4 text-zinc-500 shrink-0" />
            <input
              type={showPass ? "text" : "password"}
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm password"
              aria-label="Confirm password"
              className="w-full bg-transparent text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
            />
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-2xl px-4 py-3 text-xs font-medium bg-red-500/12 ring-1 ring-red-400/25 text-red-200 text-center"
          >
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-[50px] rounded-full bg-sky-400 hover:bg-sky-300 active:scale-[0.98] disabled:opacity-60 text-[#060709] font-semibold text-[15px] flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(56,189,248,0.22)] transition cursor-pointer"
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
    <div className="min-h-screen bg-[#060709] text-zinc-100 flex flex-col items-center justify-center px-5 py-12 relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            "radial-gradient(520px 320px at 50% -10%, rgba(56,189,248,0.14), transparent 72%), radial-gradient(420px 260px at 85% 95%, rgba(52,211,153,0.06), transparent 70%)",
        }}
      />

      <div className="w-full max-w-[390px] anim-enter space-y-7">
        <div className="flex flex-col items-center text-center space-y-3">
          <BrandLogo className="h-14 w-14" />
          <div className="space-y-1">
            <h1 className="text-[22px] font-bold tracking-tight text-white">
              Account Setup
            </h1>
            <p className="text-xs text-zinc-400">
              Miracol AutoLog · Private 3-Car Vault
            </p>
          </div>
        </div>

        <Suspense
          fallback={
            <div className="app-surface rounded-3xl p-8 text-center text-xs text-zinc-400">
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
