import Link from "next/link";

interface BrandLogoProps {
  compact?: boolean;
}

export function BrandLogo({ compact = false }: BrandLogoProps) {
  return (
    <Link
      href="/"
      id="brand-logo-link"
      className="inline-flex items-center gap-2.5 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded-lg"
    >
      <span
        aria-hidden="true"
        className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-50 border border-primary-100 transition-colors group-hover:bg-primary-100/70"
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <circle
            cx="10.5"
            cy="12"
            r="6.25"
            stroke="#E8436E"
            strokeWidth="1.9"
          />
          <circle
            cx="14.5"
            cy="12"
            r="5.25"
            stroke="#D4AF37"
            strokeWidth="1.5"
          />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span className="font-display text-[1.15rem] font-bold tracking-tight text-primary-900">
          Sofiya Bangles
        </span>
        {!compact && (
          <span className="mt-0.5 text-[0.68rem] font-medium uppercase tracking-[0.14em] text-ink-muted">
            Fine Jewellery Boutique
          </span>
        )}
      </span>
    </Link>
  );
}
