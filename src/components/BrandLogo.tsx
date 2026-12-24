export function BrandLogo({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="16" fill="#09090B" />
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="14"
        stroke="#27272A"
        strokeWidth="2"
      />
      <path
        d="M15 38L19.5 24.5C20.3 22.1 22.5 20.5 25 20.5H39C41.5 20.5 43.7 22.1 44.5 24.5L49 38"
        stroke="#38BDF8"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <rect
        x="12"
        y="35"
        width="40"
        height="12"
        rx="5"
        fill="#18181B"
        stroke="#FAFAFA"
        strokeWidth="2.8"
      />
      <circle cx="20" cy="47" r="4.5" fill="#38BDF8" />
      <circle cx="44" cy="47" r="4.5" fill="#38BDF8" />
      <path
        d="M27 41H37"
        stroke="#71717A"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="47" cy="17" r="4" fill="#34D399" />
    </svg>
  );
}
