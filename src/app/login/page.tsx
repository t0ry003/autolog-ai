"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Car, Lock, Mail, ShieldCheck, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
      setErrorText(msg);
    } finally {
      setLoading(false);
    }
  }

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
                Private
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Rareș · Claudiu · Mirela · 3-Car Service &amp; ITP Vault
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-zinc-900/85 border border-zinc-800/90 p-6 shadow-2xl backdrop-blur">
          <div className="mb-5">
            <h1 className="text-sm font-semibold text-zinc-100">
              Sign In with Email &amp; Password
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              Public registration is disabled — strictly 3 separate accounts.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Email Address (Rareș · Claudiu · Mirela)
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@email.com"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-sky-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-sky-400"
                />
              </div>
            </div>

            {errorText && (
              <div className="rounded-xl px-3.5 py-2.5 text-xs border bg-red-500/10 border-red-500/30 text-red-200">
                {errorText}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-zinc-100 text-zinc-950 hover:bg-white disabled:opacity-50 font-semibold text-sm py-2.5 px-4 flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <span>{loading ? "Signing In…" : "Sign In"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-zinc-800/80 space-y-2.5 text-xs text-zinc-400">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Locked to 3 accounts (Rareș, Claudiu, Mirela). Unactivated
                accounts receive their personal password-setup link inside the
                email digest.
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <Sparkles className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
              <span>
                Free-tier Gemini shield &amp; zero-storage text extraction keep
                cloud &amp; AI costs at $0.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
