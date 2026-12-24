export function BrandLogo({ className = "h-8 w-8" }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo-nav.png"
      alt="Miracol AutoLog AI"
      width={64}
      height={64}
      className={`${className} object-cover border border-zinc-800/90 bg-zinc-950`}
      draggable={false}
    />
  );
}
