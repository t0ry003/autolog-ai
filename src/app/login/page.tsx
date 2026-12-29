"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorText(null);
    const supabase = createClient();

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) throw error;
      await supabase.rpc("claim_my_family_slot");
      router.push("/");
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Authentication failed";
      setErrorText(
        /invalid login|credentials/i.test(msg)
          ? "Incorrect email or password. Please try again."
          : msg
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#060709] text-zinc-100 flex flex-col items-center justify-center px-5 py-12 relative overflow-hidden">
      {/* Subtle Ambient Cockpit Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            "radial-gradient(520px 320px at 50% -10%, rgba(56,189,248,0.14), transparent 72%), radial-gradient(420px 260px at 85% 95%, rgba(52,211,153,0.06), transparent 70%)",
        }}
      />

      <div className="w-full max-w-[390px] anim-enter space-y-8">
        {/* Centered App Emblem + Title */}
        <div className="flex flex-col items-center text-center space-y-4">
          <BrandLogo className="h-16 w-16 drop-shadow-[0_12px_28px_rgba(56,189,248,0.18)]" />
          <div className="space-y-1">
            <h1 className="text-[26px] font-bold tracking-tight text-white">
              Miracol AutoLog
            </h1>
            <p className="text-[13px] text-zinc-400">
              Private 3-car maintenance, ITP &amp; insurance vault
            </p>
          </div>
        </div>

        {/* iOS Inset Grouped Sign-In Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="app-surface rounded-3xl overflow-hidden divide-y divide-white/[0.06]">
            <label className="flex items-center gap-3 px-4 h-[54px] cursor-text focus-within:bg-white/[0.03] transition">
              <Mail className="h-4 w-4 text-zinc-500 shrink-0" />
              <input
                type="email"
                required
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                aria-label="Email address"
                className="w-full bg-transparent text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
              />
            </label>

            <div className="flex items-center gap-3 px-4 h-[54px] focus-within:bg-white/[0.03] transition">
              <Lock className="h-4 w-4 text-zinc-500 shrink-0" />
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                aria-label="Password"
                className="w-full bg-transparent text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="h-8 w-8 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-zinc-500 hover:text-zinc-200 cursor-pointer shrink-0 transition"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {errorText && (
            <div
              role="alert"
              className="rounded-2xl px-4 py-3 text-xs font-medium bg-red-500/12 ring-1 ring-red-400/25 text-red-200 text-center"
            >
              {errorText}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-[50px] rounded-full bg-sky-400 hover:bg-sky-300 active:scale-[0.98] disabled:opacity-60 text-[#060709] font-semibold text-[15px] flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(56,189,248,0.22)] transition cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Signing In…</span>
              </>
            ) : (
              <>
                <span>Sign In</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        {/* Quiet Footer Note */}
        <div className="flex flex-col items-center gap-2 text-center pt-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-400 bg-white/[0.04] ring-1 ring-white/[0.06] px-3 py-1 rounded-full">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>Rareș · Claudiu · Mirela</span>
          </div>
          <p className="text-[11px] text-zinc-500 max-w-[300px] leading-relaxed">
            Invite-only access. First-time accounts activate via the personal link inside the email digest.
          </p>
        </div>
      </div>
    </div>
  );
}
