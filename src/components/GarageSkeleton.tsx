import { BrandLogo } from "@/components/BrandLogo";

export function GarageSkeleton() {
  return (
    <div className="min-h-screen bg-[#060709] text-zinc-100 flex">
      {/* Desktop / Tablet Sidebar Skeleton */}
      <aside className="hidden md:flex md:flex-col w-[248px] shrink-0 border-r border-white/[0.06] bg-[#090a0d] p-4 gap-5">
        <div className="flex items-center gap-2.5 px-1">
          <BrandLogo className="h-9 w-9 shrink-0 animate-pulse" />
          <div className="space-y-1.5">
            <div className="h-3.5 w-24 rounded skeleton" />
            <div className="h-2.5 w-16 rounded skeleton" />
          </div>
        </div>

        <div className="h-10 w-full rounded-full skeleton" />

        <div className="space-y-1.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-9 w-full rounded-xl skeleton" />
          ))}
        </div>

        <div className="space-y-2 pt-2">
          <div className="h-2.5 w-16 rounded skeleton mx-2" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 w-full rounded-2xl skeleton" />
          ))}
        </div>
      </aside>

      {/* Main Content Area Skeleton */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Header Skeleton */}
        <header className="md:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between border-b border-white/[0.06] app-glass safe-pt">
          <div className="flex items-center gap-2.5">
            <BrandLogo className="h-8 w-8 shrink-0 animate-pulse" />
            <div className="h-4 w-20 rounded skeleton" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-full skeleton" />
            <div className="h-9 w-9 rounded-full skeleton" />
          </div>
        </header>

        <main className="w-full max-w-5xl mx-auto px-4 md:px-8 pt-5 pb-28 md:pb-12 space-y-5">
          {/* Mobile Pill Car Switcher */}
          <div className="md:hidden flex gap-2 overflow-hidden">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-10 w-28 shrink-0 rounded-full skeleton"
              />
            ))}
          </div>

          {/* Full-bleed Hero Card Skeleton */}
          <div className="app-surface rounded-3xl overflow-hidden">
            <div className="h-44 sm:h-52 w-full skeleton" />
            <div className="px-5 py-3.5 flex gap-4">
              <div className="h-3.5 w-36 rounded skeleton" />
              <div className="h-3.5 w-16 rounded skeleton" />
              <div className="h-3.5 w-20 rounded skeleton" />
            </div>
          </div>

          {/* 4 Legal Docs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="app-surface rounded-2xl p-4 space-y-3"
              >
                <div className="flex justify-between">
                  <div className="h-4 w-12 rounded skeleton" />
                  <div className="h-4 w-12 rounded-full skeleton" />
                </div>
                <div className="space-y-1.5">
                  <div className="h-3.5 w-24 rounded skeleton" />
                  <div className="h-3 w-20 rounded skeleton" />
                </div>
              </div>
            ))}
          </div>

          {/* 4 KPI Tiles */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="app-surface rounded-2xl p-4 space-y-2"
              >
                <div className="h-3 w-20 rounded skeleton" />
                <div className="h-5 w-24 rounded skeleton" />
                <div className="h-2.5 w-14 rounded skeleton" />
              </div>
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}
