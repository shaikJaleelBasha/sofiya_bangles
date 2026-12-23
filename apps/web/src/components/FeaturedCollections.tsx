"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

type Category = "All" | "Bridal" | "Festive" | "Everyday";

interface BangleItem {
  id: string;
  sku: string;
  name: string;
  category: Exclude<Category, "All">;
  price: number;
  rating: string;
  storeName: string;
  image: string;
  alt: string;
  sizes: string[];
  badge?: string;
}

const CATEGORIES: Category[] = ["All", "Bridal", "Festive", "Everyday"];

const FEATURED_BANGLES: BangleItem[] = [
  {
    id: "kundan-rose",
    sku: "BG-1001-RS",
    name: "Rose Kundan Stone Set",
    category: "Festive",
    price: 1850,
    rating: "4.9",
    storeName: "Sofiya Heritage House",
    image: "/images/collection-kundan.jpg",
    alt: "Four rose-pink kundan stone bangles in antique gold finish on white backdrop",
    sizes: ["2.4", "2.6", "2.8"],
    badge: "Bestseller",
  },
  {
    id: "blush-velvet",
    sku: "BG-1024-BV",
    name: "Blush Velvet Glass Stack",
    category: "Festive",
    price: 980,
    rating: "4.8",
    storeName: "Deccan Chooda Atelier",
    image: "/images/collection-velvet.jpg",
    alt: "Blush pink matte velvet bangles with fine gold-trimmed glass spacers",
    sizes: ["2.4", "2.6", "2.8"],
  },
  {
    id: "ivory-pearl",
    sku: "BG-2040-PR",
    name: "Ivory Pearl Bridal Pair",
    category: "Bridal",
    price: 2650,
    rating: "5.0",
    storeName: "Zari & Pearl Studio",
    image: "/images/collection-pearl.jpg",
    alt: "White pearl-studded bridal bangles with rose-gold rims on pure white surface",
    sizes: ["2.4", "2.6", "2.8"],
    badge: "Bridal Pick",
  },
  {
    id: "minimal-rosegold",
    sku: "BG-3012-RG",
    name: "Everyday Rose-Gold Trio",
    category: "Everyday",
    price: 1290,
    rating: "4.7",
    storeName: "Loom & Lustre",
    image: "/images/collection-minimal.jpg",
    alt: "Slim minimalist rose-gold everyday bangles on blush white marble",
    sizes: ["2.4", "2.6", "2.8"],
  },
];

function formatINR(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function FeaturedCollections() {
  const [activeCategory, setActiveCategory] = useState<Category>("All");
  const [selectedSizes, setSelectedSizes] = useState<Record<string, string>>({
    "kundan-rose": "2.6",
    "blush-velvet": "2.4",
    "ivory-pearl": "2.6",
    "minimal-rosegold": "2.8",
  });
  const [wishlist, setWishlist] = useState<Record<string, boolean>>({});

  const visibleItems =
    activeCategory === "All"
      ? FEATURED_BANGLES
      : FEATURED_BANGLES.filter((item) => item.category === activeCategory);

  const toggleWishlist = (id: string) => {
    setWishlist((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section
      id="collections"
      className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8"
    >
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-600">
            Curated Edit
          </p>
          <h2 className="font-display text-3xl font-bold tracking-tight text-primary-900 sm:text-4xl">
            Featured Collections
          </h2>
          <p className="max-w-xl text-sm leading-relaxed text-ink-secondary sm:text-base">
            True-to-color studio photography across bridal, festive, and daily wear stacks.
            Select your bangle size directly on each card.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Filter collections"
          className="inline-flex w-fit items-center gap-1 rounded-full border border-line-subtle bg-white p-1"
        >
          {CATEGORIES.map((category) => {
            const active = category === activeCategory;
            return (
              <button
                key={category}
                id={`filter-tab-${category.toLowerCase()}`}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveCategory(category)}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer sm:text-sm ${
                  active
                    ? "bg-primary-500 text-white shadow-sm"
                    : "text-ink-secondary hover:bg-primary-50 hover:text-primary-700"
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {visibleItems.map((item) => {
          const isSaved = Boolean(wishlist[item.id]);
          const selectedSize = selectedSizes[item.id] ?? "2.6";

          return (
            <article
              key={item.id}
              id={`product-card-${item.id}`}
              className="card-boutique card-boutique-interactive group flex flex-col overflow-hidden"
            >
              <div className="relative aspect-square w-full overflow-hidden bg-primary-50/40">
                <Image
                  src={item.image}
                  alt={item.alt}
                  fill
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                  className="object-cover transition-transform duration-500 group-hover:scale-105"
                />

                {item.badge && (
                  <span className="absolute left-3 top-3 rounded-full border border-primary-100 bg-white/95 px-2.5 py-1 text-[0.7rem] font-semibold text-primary-700 backdrop-blur-sm">
                    {item.badge}
                  </span>
                )}

                <button
                  id={`wishlist-btn-${item.id}`}
                  type="button"
                  aria-label={isSaved ? `Remove ${item.name} from wishlist` : `Save ${item.name} to wishlist`}
                  aria-pressed={isSaved}
                  onClick={() => toggleWishlist(item.id)}
                  className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border border-line-subtle bg-white/95 text-primary-500 shadow-sm transition-transform hover:scale-105 cursor-pointer"
                >
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill={isSaved ? "#E8436E" : "none"}
                    stroke="#E8436E"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
                  </svg>
                </button>
              </div>

              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[0.7rem] text-ink-muted">{item.sku}</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-ink-secondary">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" aria-hidden="true">
                      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                    </svg>
                    {item.rating}
                  </span>
                </div>

                <h3 className="mt-1.5 text-base font-semibold leading-snug text-ink">
                  {item.name}
                </h3>
                <p className="mt-0.5 text-xs text-ink-muted">{item.storeName}</p>

                <div className="mt-3 flex items-center justify-between">
                  <span className="text-lg font-bold tracking-tight text-price tabular-nums">
                    {formatINR(item.price)}
                  </span>
                  <span className="text-[0.72rem] font-medium text-primary-700">
                    {item.category}
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-1.5" role="group" aria-label={`Select size for ${item.name}`}>
                  <span className="mr-1 text-[0.72rem] font-medium text-ink-muted">Size</span>
                  {item.sizes.map((size) => {
                    const active = selectedSize === size;
                    return (
                      <button
                        key={size}
                        type="button"
                        onClick={() =>
                          setSelectedSizes((prev) => ({ ...prev, [item.id]: size }))
                        }
                        aria-pressed={active}
                        className={`min-h-7 rounded-md border px-2 py-0.5 text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                          active
                            ? "border-primary-500 bg-primary-50 text-primary-800"
                            : "border-line-subtle bg-white text-ink-secondary hover:border-primary-200 hover:bg-primary-50/50"
                        }`}
                      >
                        {size}
                      </button>
                    );
                  })}
                </div>

                <Link
                  href="/login"
                  className="btn-blush-outline mt-4 !min-h-10 w-full !py-2 !text-xs"
                >
                  Sign In to Enquire
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
