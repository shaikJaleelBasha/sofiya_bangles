import Link from "next/link";
import { BrandLogo } from "./BrandLogo";

export function SiteFooter() {
  return (
    <footer className="border-t border-line-subtle bg-white">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-xs space-y-2.5">
            <BrandLogo compact />
            <p className="text-sm leading-relaxed text-ink-secondary">
              Handcrafted bridal, festive, and everyday bangles curated from trusted local sellers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-sm font-medium text-ink-secondary">
            <Link href="/#collections" className="transition-colors hover:text-primary-600">
              Collections
            </Link>
            <Link href="/#craftsmanship" className="transition-colors hover:text-primary-600">
              Craftsmanship
            </Link>
            <Link href="/#sizes" className="transition-colors hover:text-primary-600">
              Size Guide
            </Link>
            <Link href="/login" className="text-primary-700 transition-colors hover:text-primary-500">
              Sign In
            </Link>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-line-subtle pt-6 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 Sofiya Bangles. All rights reserved.</p>
          <p className="flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-gold" aria-hidden="true" />
            Contemporary Luxury Jewellery Platform
          </p>
        </div>
      </div>
    </footer>
  );
}
