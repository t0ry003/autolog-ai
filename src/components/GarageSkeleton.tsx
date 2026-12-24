import { BrandLogo } from "@/components/BrandLogo";

export function GarageSkeleton() {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 pb-28 md:pb-16">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            "radial-gradient(680px 300px at 15% -6%, rgba(56,189,248,0.08), transparent 70%), radial-gradient(560px 280px at 90% 2%, rgba(52,211,153,0.06), transparent 70%)",
        }}
      />

      {/* Matching Sticky Header Skeleton */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-xl safe-pt">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BrandLogo className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl animate-pulse" />
            <div className="space-y-1.5">
              <div className="h-3.5 w-28 rounded-md skeleton" />
              <div className="hidden sm:block h-2.5 w-36 rounded-md skeleton" />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden sm:block h-9 w-32 rounded-xl skeleton" />
            <div className="h-9 w-9 rounded-xl skeleton" />
            <div className="hidden sm:block h-9 w-20 rounded-xl skeleton" />
            <div className="h-9 w-9 rounded-xl skeleton" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-4 sm:pt-6 space-y-5 sm:space-y-6">
        {/* Car Switcher Skeleton */}
        <div className="flex gap-2.5 overflow-hidden sm:grid sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="shrink-0 w-[235px] sm:w-auto rounded-2xl p-3 bg-zinc-900/50 border border-zinc-800/80 space-y-2.5"
            >
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-14 rounded-xl skeleton shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3.5 w-20 rounded skeleton" />
                  <div className="h-2.5 w-16 rounded skeleton" />
                </div>
              </div>
              <div className="flex justify-between">
                <div className="h-2.5 w-16 rounded skeleton" />
                <div className="h-2.5 w-12 rounded skeleton" />
              </div>
            </div>
          ))}
        </div>

        {/* Active Car Hero Skeleton */}
        <div className="rounded-3xl bg-zinc-900/75 border border-zinc-800/90 overflow-hidden p-4 sm:p-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 flex-1">
              <div className="h-40 w-full sm:h-24 sm:w-36 rounded-2xl skeleton shrink-0" />
              <div className="space-y-2.5 flex-1">
                <div className="flex items-center gap-2">
                  <div className="h-6 w-24 rounded-lg skeleton" />
                  <div className="h-5 w-20 rounded-md skeleton" />
                </div>
                <div className="h-3.5 w-36 rounded skeleton" />
                <div className="h-5 w-48 rounded-lg skeleton" />
              </div>
            </div>
            <div className="flex gap-2">
              <div className="h-10 sm:h-9 w-28 rounded-xl skeleton flex-1 md:flex-initial" />
              <div className="h-10 sm:h-9 w-28 rounded-xl skeleton flex-1 md:flex-initial" />
            </div>
          </div>
        </div>

        {/* 4 Legal Docs Skeleton */}
        <div className="space-y-3">
          <div className="h-3 w-32 rounded skeleton" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-2xl bg-zinc-900/60 border border-zinc-800/80 p-3.5 sm:p-4 space-y-3"
              >
                <div className="flex justify-between">
                  <div className="h-4 w-12 rounded skeleton" />
                  <div className="h-4 w-14 rounded-full skeleton" />
                </div>
                <div className="space-y-1.5">
                  <div className="h-3 w-24 rounded skeleton" />
                  <div className="h-3 w-20 rounded skeleton" />
                </div>
                <div className="pt-2 border-t border-zinc-800/70 flex justify-between">
                  <div className="h-3 w-10 rounded skeleton" />
                  <div className="h-3 w-12 rounded skeleton" />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* KPI Cards Skeleton */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-2xl bg-zinc-900/55 border border-zinc-800/80 p-3.5 sm:p-4 space-y-2"
            >
              <div className="h-3 w-20 rounded skeleton" />
              <div className="h-5 w-24 rounded skeleton" />
            </div>
          ))}
        </div>

        {/* History Card Skeleton */}
        <div className="rounded-3xl bg-zinc-900/65 border border-zinc-800/90 p-4 sm:p-5 space-y-4">
          <div className="flex justify-between items-center">
            <div className="space-y-1.5">
              <div className="h-4 w-32 rounded skeleton" />
              <div className="h-3 w-48 rounded skeleton" />
            </div>
            <div className="hidden sm:flex gap-2">
              <div className="h-9 w-24 rounded-xl skeleton" />
              <div className="h-9 w-28 rounded-xl skeleton" />
            </div>
          </div>
          <div className="space-y-2.5">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="rounded-2xl bg-zinc-950/80 border border-zinc-800/80 p-4 space-y-2"
              >
                <div className="flex justify-between">
                  <div className="h-4 w-44 rounded skeleton" />
                  <div className="h-4 w-16 rounded skeleton" />
                </div>
                <div className="h-3 w-36 rounded skeleton" />
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
