"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BrandLogo } from "./BrandLogo";

const NAV_LINKS = [
  { href: "/#collections", label: "Collections" },
  { href: "/#craftsmanship", label: "Craftsmanship" },
  { href: "/#sizes", label: "Size Guide" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const isLogin = pathname === "/login";

  return (
    <header className="sticky top-0 z-40 w-full border-b border-line-subtle bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <BrandLogo />

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-8"
        >
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-ink-secondary transition-colors hover:text-primary-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {isLogin ? (
            <Link href="/" id="nav-home-btn" className="btn-blush-outline !min-h-10 !py-2">
              Browse Boutique
            </Link>
          ) : (
            <Link href="/login" id="nav-login-btn" className="btn-rose !min-h-10 !py-2">
              Sign In
            </Link>
          )}
        </div>

        <button
          id="mobile-menu-toggle"
          type="button"
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line-subtle bg-white text-primary-900 transition-colors hover:bg-primary-50 md:hidden"
        >
          {menuOpen ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 7h16" />
              <path d="M4 12h16" />
              <path d="M4 17h16" />
            </svg>
          )}
        </button>
      </div>

      {menuOpen && (
        <div className="border-t border-line-subtle bg-white px-4 pb-4 pt-3 md:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-ink-secondary transition-colors hover:bg-primary-50 hover:text-primary-700"
              >
                {link.label}
              </Link>
            ))}
            <div className="mt-2 pt-2 border-t border-line-subtle">
              {isLogin ? (
                <Link
                  href="/"
                  id="mobile-nav-home-btn"
                  onClick={() => setMenuOpen(false)}
                  className="btn-blush-outline w-full"
                >
                  Browse Boutique
                </Link>
              ) : (
                <Link
                  href="/login"
                  id="mobile-nav-login-btn"
                  onClick={() => setMenuOpen(false)}
                  className="btn-rose w-full"
                >
                  Sign In
                </Link>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
