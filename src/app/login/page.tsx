"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Car, Lock, Mail, Sparkles, ShieldCheck, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup" | "magic">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    const supabase = createClient();

    try {
      if (mode === "magic") {
        const { error } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (error) throw error;
        setMessage({
          kind: "ok",
          text: "Check your inbox — we sent a sign-in link to your email.",
        });
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (error) throw error;
        if (data.session) {
          await supabase.rpc("claim_my_family_slot");
          router.push("/");
          router.refresh();
          return;
        }
        setMessage({
          kind: "ok",
          text: "Account created! Confirm the email link we just sent, then sign in.",
        });
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        await supabase.rpc("claim_my_family_slot");
        router.push("/");
        router.refresh();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Authentication failed";
      setMessage({ kind: "err", text: msg });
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
                Family Garage
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              3-Car Service History · ITP · RCA · Rovinietă
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-zinc-900/85 border border-zinc-800/90 p-6 shadow-2xl backdrop-blur">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-950 border border-zinc-800 mb-6 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setMessage(null);
              }}
              className={`py-2 rounded-lg transition cursor-pointer ${
                mode === "signin"
                  ? "bg-zinc-800 text-white shadow"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setMessage(null);
              }}
              className={`py-2 rounded-lg transition cursor-pointer ${
                mode === "signup"
                  ? "bg-zinc-800 text-white shadow"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              First Setup
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("magic");
                setMessage(null);
              }}
              className={`py-2 rounded-lg transition cursor-pointer ${
                mode === "magic"
                  ? "bg-zinc-800 text-white shadow"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Magic Link
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Family Email (Me · Dad · Mom)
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

            {mode !== "magic" && (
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
                    autoComplete={
                      mode === "signup" ? "new-password" : "current-password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-sky-400"
                  />
                </div>
              </div>
            )}

            {message && (
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                  message.kind === "ok"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                    : "bg-red-500/10 border-red-500/30 text-red-200"
                }`}
              >
                {message.text}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-zinc-100 text-zinc-950 hover:bg-white disabled:opacity-50 font-medium text-sm py-2.5 px-4 flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <span>
                {loading
                  ? "Connecting…"
                  : mode === "magic"
                  ? "Send Magic Sign-In Link"
                  : mode === "signup"
                  ? "Create Family Account"
                  : "Open Miracol Garage"}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-zinc-800/80 space-y-2.5 text-xs text-zinc-400">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Protected by household Row-Level Security — only invited family
                emails (Me, Dad, Mom) can access your cars or history.
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <Sparkles className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
              <span>
                Zero-storage document scanning: Gemini extracts all text, dates,
                VIN &amp; costs straight into the database without keeping heavy
                PDFs.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
