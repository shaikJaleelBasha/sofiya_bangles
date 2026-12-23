import Image from "next/image";
import Link from "next/link";
import { FeaturedCollections } from "@/components/FeaturedCollections";

const BOUTIQUE_PROMISES = [
  {
    title: "Verified Local Artisans",
    description:
      "Every bangle set is listed directly by approved boutique sellers with authentic imagery and transparent stock.",
  },
  {
    title: "Exact Size Inventory",
    description:
      "Independent stock tracking for sizes 2.4, 2.6, and 2.8 so the exact fit you pick is ready when you enquire.",
  },
  {
    title: "Direct WhatsApp Enquiry",
    description:
      "Connect seamlessly with each seller store to confirm styling, bridal sets, or bulk festive orders.",
  },
];

const SIZE_GUIDE = [
  { size: "2.4", diameter: "57.2 mm", circumference: "179.7 mm", fit: "Small / Petite" },
  { size: "2.6", diameter: "60.3 mm", circumference: "189.4 mm", fit: "Medium (Most Popular)" },
  { size: "2.8", diameter: "63.5 mm", circumference: "199.5 mm", fit: "Large" },
];

export default function HomePage() {
  return (
    <div className="w-full">
      {/* Editorial Pink & White Hero */}
      <section className="relative overflow-hidden border-b border-line-subtle bg-gradient-to-br from-white via-primary-50/45 to-primary-50">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-12 lg:gap-12 lg:px-8">
          <div className="space-y-6 lg:col-span-6">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-600">
              Sofiya Bangles Boutique
            </p>
            <h1 className="font-display text-4xl font-bold leading-[1.12] tracking-tight text-primary-900 sm:text-5xl lg:text-[3.35rem]">
              Handcrafted bangles for every celebration.
            </h1>
            <p className="max-w-lg text-base leading-relaxed text-ink-secondary sm:text-lg">
              Explore blush kundan, ivory pearl bridal pairs, and slim rose-gold stacks
              curated from independent bangle ateliers — all in one serene marketplace.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <a href="#collections" id="hero-explore-btn" className="btn-rose">
                Explore Collections
              </a>
              <Link href="/login" id="hero-login-btn" className="btn-blush-outline">
                Sign In to Account
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-line-subtle pt-6 text-sm text-ink-secondary">
              <div>
                <p className="font-display text-xl font-bold text-primary-900 tabular-nums">
                  2.4 – 2.8
                </p>
                <p className="text-xs text-ink-muted">Standard sizes tracked</p>
              </div>
              <div>
                <p className="font-display text-xl font-bold text-primary-900 tabular-nums">
                  100%
                </p>
                <p className="text-xs text-ink-muted">Verified seller stores</p>
              </div>
              <div>
                <p className="font-display text-xl font-bold text-primary-900 tabular-nums">
                  Direct
                </p>
                <p className="text-xs text-ink-muted">WhatsApp store enquiry</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative mx-auto aspect-[4/3] w-full max-w-xl overflow-hidden rounded-2xl border border-line-subtle bg-white shadow-[0_20px_50px_-24px_rgba(122,13,60,0.22)]">
              <Image
                src="/images/hero-bangles.jpg"
                alt="Stacked blush pink enamel, rose-gold, and pearl bangles arranged on white marble with pastel pink silk"
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Featured Collections */}
      <FeaturedCollections />

      {/* Craftsmanship Strip */}
      <section
        id="craftsmanship"
        className="border-y border-line-subtle bg-primary-50/55 py-16 sm:py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-600">
              The Boutique Promise
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-primary-900">
              Designed for clarity, crafted for celebrations.
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {BOUTIQUE_PROMISES.map((promise, index) => (
              <div key={promise.title} className="card-boutique p-6">
                <div className="mb-4 flex items-center gap-3">
                  <span className="font-mono text-xs font-medium text-primary-600">
                    0{index + 1}
                  </span>
                  <span className="h-px flex-1 bg-line-subtle" aria-hidden="true" />
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-gold"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="text-base font-semibold text-ink">{promise.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                  {promise.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bangle Size Guide */}
      <section
        id="sizes"
        className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8"
      >
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-600">
              Fit Reference
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-primary-900">
              Find Your Bangle Size
            </h2>
            <p className="text-sm leading-relaxed text-ink-secondary sm:text-base">
              Measure the inner diameter of a well-fitting bangle you already own to pick
              your exact variant across every store.
            </p>
          </div>

          <div className="card-boutique overflow-hidden lg:col-span-7">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line-subtle bg-primary-50/70 text-xs font-semibold uppercase tracking-wider text-primary-800">
                  <tr>
                    <th className="px-5 py-3.5">Size</th>
                    <th className="px-5 py-3.5">Inner Diameter</th>
                    <th className="px-5 py-3.5">Circumference</th>
                    <th className="px-5 py-3.5">Typical Fit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-subtle">
                  {SIZE_GUIDE.map((row) => (
                    <tr
                      key={row.size}
                      className="bg-white transition-colors hover:bg-primary-50/35"
                    >
                      <td className="px-5 py-3.5 font-mono font-semibold text-primary-700">
                        {row.size}
                      </td>
                      <td className="px-5 py-3.5 text-ink tabular-nums">
                        {row.diameter}
                      </td>
                      <td className="px-5 py-3.5 text-ink-secondary tabular-nums">
                        {row.circumference}
                      </td>
                      <td className="px-5 py-3.5 text-ink-secondary">{row.fit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Account Invitation Band */}
      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-line bg-gradient-to-r from-primary-50 via-white to-primary-50/70 p-8 sm:flex-row sm:items-center sm:p-10">
          <div className="max-w-xl space-y-2">
            <h2 className="font-display text-2xl font-bold text-primary-900 sm:text-3xl">
              Shoppers, Sellers &amp; Boutique Admins
            </h2>
            <p className="text-sm leading-relaxed text-ink-secondary sm:text-base">
              Sign in to access your saved wishlist, manage bangle stock by size, or
              review verified sales from your store dashboard.
            </p>
          </div>
          <Link href="/login" id="cta-login-btn" className="btn-rose shrink-0">
            Go to Sign In
          </Link>
        </div>
      </section>
    </div>
  );
}
