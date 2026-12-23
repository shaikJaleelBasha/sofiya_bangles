import type { Metadata } from "next";
import Image from "next/image";
import { LoginForm } from "@/components/LoginForm";

export const metadata: Metadata = {
  title: "Sign In",
  description:
    "Sign in to your Sofiya Bangles customer, seller, or administrator account.",
};

export default function LoginPage() {
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-primary-50/75 via-canvas to-white py-12 sm:py-16 lg:py-20">
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8">
        {/* Editorial Jewellery Visual Panel (Desktop) */}
        <div className="hidden lg:col-span-6 lg:block">
          <div className="relative aspect-[3/4] max-h-[640px] w-full overflow-hidden rounded-3xl border border-line-subtle bg-white shadow-[0_24px_60px_-28px_rgba(122,13,60,0.28)]">
            <Image
              src="/images/login-bangles.jpg"
              alt="Handcrafted rose-gold kundan and ivory pearl bangles resting on soft blush silk"
              fill
              priority
              sizes="50vw"
              className="object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-primary-900/92 via-primary-900/62 to-transparent px-8 pb-8 pt-24 text-white">
              <div className="mb-3 flex items-center gap-2">
                <span className="h-px w-8 bg-gold" aria-hidden="true" />
                <span className="text-[0.7rem] font-semibold uppercase tracking-[0.2em] text-primary-50">
                  Crafted with Rose &amp; Gold
                </span>
              </div>
              <p className="font-display text-2xl font-semibold leading-snug">
                Every celebration begins with the right pair of bangles.
              </p>
              <p className="mt-2 text-sm text-primary-50/90">
                Access curated collections, live size inventory, and direct boutique
                enquiries from one calm workspace.
              </p>
            </div>
          </div>
        </div>

        {/* Login Form Column */}
        <div className="flex flex-col items-center lg:col-span-6 lg:items-end">
          <div className="mb-6 w-full max-w-md lg:hidden">
            <div className="relative h-44 w-full overflow-hidden rounded-2xl border border-line-subtle bg-white shadow-sm">
              <Image
                src="/images/hero-bangles.jpg"
                alt="Blush pink enamel and pearl bangles on white marble"
                fill
                priority
                sizes="100vw"
                className="object-cover object-center"
              />
            </div>
          </div>

          <LoginForm />
        </div>
      </div>
    </section>
  );
}
