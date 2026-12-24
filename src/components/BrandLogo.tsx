export function BrandLogo({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="al-g" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#09090b" />
      <rect
        x="1.5"
        y="1.5"
        width="61"
        height="61"
        rx="14.5"
        fill="none"
        stroke="url(#al-g)"
        strokeOpacity="0.5"
        strokeWidth="2"
      />
      <path
        d="M13 33.5c0-1.9 1.4-3.4 3.2-3.6l2.8-6.4c.8-1.8 2.6-3 4.6-3h10.8c2 0 3.8 1.2 4.6 3l2.8 6.4c1.8.2 3.2 1.7 3.2 3.6V40c0 1.3-1 2.3-2.3 2.3H41a4.2 4.2 0 0 1-8.2 0h-7.6a4.2 4.2 0 0 1-8.2 0h-1.7A2.3 2.3 0 0 1 13 40v-6.5Z"
        fill="#fafafa"
      />
      <path
        d="M21.4 29.2l1.8-4.3c.4-.9 1.2-1.4 2.2-1.4h7.2c1 0 1.8.5 2.2 1.4l1.8 4.3H21.4Z"
        fill="#09090b"
      />
      <circle cx="21.1" cy="41.4" r="2.6" fill="#09090b" />
      <circle cx="21.1" cy="41.4" r="1.1" fill="#38bdf8" />
      <circle cx="36.9" cy="41.4" r="2.6" fill="#09090b" />
      <circle cx="36.9" cy="41.4" r="1.1" fill="#38bdf8" />
      <rect x="38.5" y="33.5" width="4" height="2" rx="1" fill="#34d399" />
      <path
        d="M47 14l1.9 5.1L54 21l-5.1 1.9L47 28l-1.9-5.1L40 21l5.1-1.9Z"
        fill="#38bdf8"
      />
      <circle cx="51" cy="14" r="1.6" fill="#34d399" />
      <rect
        x="13"
        y="47.5"
        width="32"
        height="3"
        rx="1.5"
        fill="url(#al-g)"
        fillOpacity="0.85"
      />
    </svg>
  );
}
