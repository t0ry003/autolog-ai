"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeIconButton } from "@/components/ThemeProvider";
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
    <div className="min-h-screen bg-[var(--bg)] text-[var(--label)] flex flex-col items-center justify-center px-5 py-12 relative">
      <div className="fixed top-4 right-4 z-10 safe-pt">
        <ThemeIconButton />
      </div>

      <div className="w-full max-w-[380px] anim-enter space-y-7">
        {/* Centered App Emblem + Title */}
        <div className="flex flex-col items-center text-center space-y-4">
          <BrandLogo className="h-[68px] w-[68px] drop-shadow-md" />
          <div className="space-y-1">
            <h1 className="text-[28px] font-bold tracking-tight text-[var(--label)] leading-tight">
              Miracol AutoLog
            </h1>
            <p className="text-[14px] text-[var(--label-2)]">
              Private 3-car service, ITP &amp; insurance vault
            </p>
          </div>
        </div>

        {/* Apple Inset Grouped Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="apple-card overflow-hidden">
            <label
              className="flex items-center gap-3 px-4 h-[52px] cursor-text border-b transition focus-within:bg-[var(--surface-hover)]"
              style={{ borderColor: "var(--separator)" }}
            >
              <Mail className="h-4 w-4 text-[var(--label-3)] shrink-0" />
              <input
                type="email"
                required
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                aria-label="Email address"
                className="w-full bg-transparent text-base sm:text-[15px] text-[var(--label)] placeholder:text-[var(--label-3)] focus:outline-none"
              />
            </label>

            <div className="flex items-center gap-3 px-4 h-[52px] transition focus-within:bg-[var(--surface-hover)]">
              <Lock className="h-4 w-4 text-[var(--label-3)] shrink-0" />
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                aria-label="Password"
                className="w-full bg-transparent text-base sm:text-[15px] text-[var(--label)] placeholder:text-[var(--label-3)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="h-8 w-8 rounded-full hover:bg-[var(--surface-2)] flex items-center justify-center text-[var(--label-3)] hover:text-[var(--label)] cursor-pointer shrink-0 transition"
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
              className="apple-status-bad rounded-2xl px-4 py-3 text-xs font-medium text-center"
            >
              {errorText}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="apple-btn-primary w-full h-[50px] text-[15px] flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer shadow-sm"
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

        {/* Quiet Footer */}
        <div className="flex flex-col items-center gap-2 text-center pt-1">
          <div className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--label-2)] bg-[var(--surface)] px-3.5 py-1 rounded-full" style={{ boxShadow: "var(--shadow-card)" }}>
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--green)]" />
            <span>Rareș · Claudiu · Mirela</span>
          </div>
          <p className="text-[12px] text-[var(--label-3)] max-w-[290px] leading-relaxed">
            Invite-only family vault. Unactivated accounts receive their setup link by email.
          </p>
        </div>
      </div>
    </div>
  );
}
