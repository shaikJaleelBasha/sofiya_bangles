# 🌸 Sofiya Bangles — Brand Colours & UI Theme Guidelines

> **A practical design-system guide for Web Admin and Mobile Shopper experiences**  
> *Version 1.0 • 14 November 2026 • Single Source of Truth for Visual Design*

![Brand Identity](https://img.shields.io/badge/Brand-Sofiya%20Bangles-E8436E?style=for-the-badge)
![Status](https://img.shields.io/badge/Status-Canonical%20Design%20System-success?style=for-the-badge)
![WCAG](https://img.shields.io/badge/Accessibility-WCAG%202.2%20AA-2563EB?style=for-the-badge)
![Platforms](https://img.shields.io/badge/Platforms-Web%20%7C%20Mobile%20(React%20Native)-D4AF37?style=for-the-badge)

---

## 🧭 1. Design Direction

Sofiya Bangles feels like a **contemporary luxury jewellery boutique**: refined, warm, premium, celebration-ready, and effortless to shop. Product photography is the undisputed hero.

```mermaid
graph LR
    Hero["💎 Hero: Product Photography"] --> Rose["🌸 Sofiya Rose (Brand CTA)"]
    Hero --> Gold["✨ Bangle Gold (Jewellery Accent)"]
    Hero --> Sapphire["🔷 Sapphire Blue (Admin/Analytics)"]
    Hero --> Terracotta["🏷️ Terracotta (Clear Pricing)"]
    Hero --> Neutral["🏛️ Calm Clean Neutrals (Readability)"]
```

### Core Design Principles

| Principle | Meaning & UI Execution |
| :--- | :--- |
| **💎 Jewellery-First** | Large, clean product imagery (1:1 square). Avoid busy backgrounds, clutter, or overwhelming gradients. |
| **✨ Elegant, Not Ornamental** | Rose and Gold are controlled accents, never a full-screen wash. Let the craftsmanship shine. |
| **🏷️ Clear Commerce** | Prices, discounts, stock availability, and CTAs must be instantly scannable without visual fatigue. |
| **🔄 One Shared System** | Web Admin and Mobile Shopper apps share identical semantic token names and unified visual rules. |
| **♿ Accessible by Default** | Strict WCAG 2.2 AA compliance: minimum 4.5:1 text contrast, 44×44 pt touch targets, keyboard navigation. |

> [!NOTE]
> **Brand Personality Keywords:**  
> `Elegant` • `Warm` • `Trustworthy` • `Contemporary` • `Celebration-Ready`

---

## 🎨 2. Core Brand Palette (Sofiya Rose)

The canonical primary palette represents celebration, femininity, and premium craftsmanship.  
Use **`primary-500`** as the main Call to Action (CTA) and **`primary-600` / `primary-700`** for hover/pressed states.

| Token | Swatch | Hex Code | Purpose & Recommended Usage |
| :--- | :---: | :---: | :--- |
| `primary-50` | 🍧 | `#FFF0F3` | Soft blush backgrounds, subtle card highlights, selected list items |
| `primary-100` | 🌸 | `#FFD6DE` | Subtle borders, light chip badges, active pill backgrounds |
| `primary-200` | 🌷 | `#FFB3C2` | Gradient stops, subtle hover surface highlights |
| `primary-300` | 🌺 | `#FF8099` | Decorative highlights, subtle icons |
| `primary-400` | 💖 | `#FF4D70` | Accent strokes, secondary button borders, tag outlines |
| **`primary-500`** | 🌹 | **`#E8436E`** | **Primary Brand CTA**, active tabs, brand icons, core focal points |
| `primary-600` | 🍷 | `#CC3366` | Hover state, button gradient midpoint, secondary emphasis |
| `primary-700` | 🍇 | `#B3245A` | Pressed button state, deep rose text emphasis |
| `primary-800` | 🍫 | `#991A4D` | Deep rose borders, dark decorative accents |
| `primary-900` | 🥀 | `#7A0D3C` | Strong brand emphasis, dark rose headings, high-contrast text |

> [!WARNING]
> **Token Reconciliation Notice:**  
> Historical drafts contained a slight mismatch between Web (`#E8436E`) and Mobile (`#E11D48`). **Both Web and Mobile platforms are now standardized on canonical `#E8436E` (`primary-500`)** to prevent cross-platform visual drift.

---

## 💍 3. Secondary & Jewellery Accent Colours

Jewellery requires specialized visual cues to communicate luxury, authenticity, and clear pricing:

| Token | Swatch | Hex Code | Role | Usage Guidance |
| :--- | :---: | :---: | :--- | :--- |
| `secondary-50` | 🧊 | `#F0F7FF` | Soft Blue Surface | Info banners, subtle table hover rows in Admin |
| `secondary-100` | 💧 | `#DBECFF` | Light Blue Tint | Information badges, metadata container |
| `secondary-300` | 🌀 | `#85B8FF` | Chart Highlight | Secondary data visualisations, trends |
| `secondary-500` | 🔷 | `#2563EB` | **Sapphire Blue** | Admin links, data analytics, secondary operational actions |
| `secondary-600` | 🌊 | `#1D4ED8` | Deep Blue | Link hover, high-priority dashboard charts |
| `secondary-700` | 🌌 | `#1E40AF` | Indigo / Navy | Dense data table headers, dark operational emphasis |
| **`accent.gold`** | ✨ | **`#D4AF37`** | **Bangle Gold** | **Jewellery accent only**: rating stars, bridal tags, verified stamps |
| **`text.price`** | 🏷️ | **`#C25B3E`** | **Terracotta** | Dedicated customer price tag & monetary emphasis |
| `accent.orange` | 💥 | `#EA580C` | Promotion Orange | Limited-time deals, discount chips (used sparingly) |

> [!CAUTION]
> **The Bangle Gold Rule:**  
> `#D4AF37` (Gold) is a **precious jewellery accent**, NOT a general-purpose button or background color. Never use Gold for primary buttons or long body copy. Reserve it exclusively for review stars, bridal/heritage badges, and fine filigree dividers.

---

## 🏛️ 4. Neutral & Surface Palette

Neutral surfaces create a calm, museum-grade backdrop for radiant bangles:

| Token | Web Hex | Mobile Hex | Usage & Purpose |
| :--- | :---: | :---: | :--- |
| `surface.bg` | `#FAFAFA` | `#F8FAFC` | Main application screen background canvas |
| `surface.card` | `#FFFFFF` | `#FFFFFF` | Cards, dialogs, bottom sheets, elevated popovers |
| `surface.muted` | `#F1F5F9` | `#F1F5F9` | Form input backgrounds, table headers, inactive tabs |
| `text.primary` | `#0F172A` | `#0F172A` | Main page titles, product titles, dark high-contrast body |
| `text.secondary`| `#475569` | `#64748B` | Supporting descriptions, metadata, subtitles |
| `text.muted` | `#64748B` | `#94A3B8` | Input placeholders, disabled text, caption timestamps |
| `border.default`| `#E2E8F0` | `#F1F5F9` | Card outlines, delicate section dividers |
| `border.strong` | `#CBD5E1` | `#CBD5E1` | Form input boundaries, active borders |

---

## 🚦 5. Semantic Status Colours

Feedback must be unmistakable across all operational and customer states:

| State | Background | Text | Border / Indicator | System Usage |
| :--- | :---: | :---: | :---: | :--- |
| **🟢 Success** | `#ECFDF5` | `#047857` | `#10B981` | Sale confirmed, stock updated, payment received |
| **🟡 Warning** | `#FFFBEB` | `#B45309` | `#F59E0B` | Low stock alert (<5 items), pending seller review |
| **🔴 Danger / Error** | `#FEF2F2` | `#B91C1C` | `#EF4444` | Insufficient stock, validation error, cancel action |
| **🔵 Info** | `#EFF6FF` | `#1D4ED8` | `#3B82F6` | System tips, order notes, WhatsApp external disclaimer |

> [!IMPORTANT]
> **Accessibility Requirement:** Never communicate status by color alone! Always pair color with an explicit label (`In Stock`, `Low Stock`, `Out of Stock`) or an accessible icon.

---

## 🔤 6. Typography System

The typography pairs editorial elegance with technical precision:

```mermaid
graph TD
    Editorial["👑 Playfair Display (Serif)"] -->|Display / Hero / Editorial| Titles["Marketing Heroes & Showcase Headers"]
    UI["📱 Inter (Sans-Serif)"] -->|Product UI / Controls / Body| General["Nav, Product Cards, Buttons, Tables, Cart"]
    Technical["💻 Fira Code (Monospace)"] -->|SKU / IDs / References| Codes["SKU-BG-1001, Order #SL-10458, Timestamps"]
```

### Recommended Type Scale

| Token | Size / Line Height | Font Family | Weight | Example Application |
| :--- | :---: | :---: | :---: | :--- |
| `display-xl` | 48 / 56 px | Playfair Display | 800 Bold | Marketing campaign hero |
| `display-lg` | 40 / 48 px | Playfair Display | 800 Bold | Category showcase hero |
| `display-md` | 36 / 44 px | Playfair Display | 700 Bold | Section header |
| `headline-xl` | 32 / 40 px | Inter | 700 Bold | Web dashboard page title |
| `headline-lg` | 28 / 36 px | Inter | 700 Bold | Mobile main screen title |
| `headline-md` | 24 / 32 px | Inter | 700 Bold | Dashboard KPI metric header |
| `headline-sm` | 22 / 28 px | Inter | 600 SemiBold | Card group heading |
| `title-lg` | 20 / 28 px | Inter | 600 SemiBold | Product detail title |
| `title-md` | 18 / 24 px | Inter | 600 SemiBold | Product catalogue card title |
| `title-sm` | 16 / 22 px | Inter | 600 SemiBold | Subsection title |
| `body-lg` | 18 / 28 px | Inter | 400 Regular | Lead story paragraph |
| `body-md` | 16 / 24 px | Inter | 400 Regular | Standard body copy & descriptions |
| `body-sm` | 14 / 20 px | Inter | 400 Regular | Supporting copy, form helper text |
| `label-lg` | 14 / 20 px | Inter | 600 SemiBold | Primary CTA button label |
| `label-md` | 13 / 18 px | Inter | 600 SemiBold | Form input labels, category chips |
| `label-sm` | 12 / 16 px | Inter | 600 SemiBold | Size selectors (2.4, 2.6, 2.8), status badges |
| `caption` | 12 / 16 px | Inter | 400 Regular | Timestamps, terms disclaimers |
| `code-sm` | 13 / 18 px | Fira Code | 500 Medium | SKU tags (`BG-1001-RED`), Order IDs |

---

## 📐 7. Spacing, Layout & Responsive Grid

The layout is anchored on a rigid **4px / 8px scale**:

| Token | Value | System Usage |
| :--- | :---: | :--- |
| `space-1` | 4 px | Icon-to-text gap, compact badge padding |
| `space-2` | 8 px | Micro gaps between list items, chip margins |
| `space-3` | 12 px | Card internal padding (mobile), button vertical padding |
| `space-4` | 16 px | **Standard screen margin**, card padding, list gutters |
| `space-5` | 20 px | Form field vertical separation |
| `space-6` | 24 px | Section spacing, desktop card gap |
| `space-8` | 32 px | Major section divider spacing |
| `space-10` | 40 px | Prominent content block margin |
| `space-11` | 44 px | **Minimum interactive touch target size** on mobile |
| `space-12` | 48 px | Modal header/body separation |
| `space-16` | 64 px | Web hero banner top/bottom padding |

### Responsive Breakpoints

| Breakpoint | Width Window | Layout & Navigation Rule |
| :--- | :---: | :--- |
| **`sm` (Mobile)** | `< 640 px` | Single-column catalogue; persistent bottom tab navigation; full-width bottom sheets. |
| **`md` (Tablet)** | `640 – 1023 px` | 2 or 3-column product grid; collapsible side navigation rail; modal dialogs. |
| **`lg` (Desktop)**| `1024 – 1279 px`| Persistent sidebar navigation; 4-column product grid; dense operational tables. |
| **`xl` (Wide)** | `1280 px +` | Centered maximum width container (`1440 px`); expanded analytics charts. |

### Product Photography Rules
- **Aspect Ratio:** Always enforce a **1:1 square ratio** on product catalogue cards.
- **Lighting & Background:** Neutral cream or white studio backdrop, ensuring true-to-life bangle colors.
- **Variant Coverage:** Highlighting specific size (2.4, 2.6, 2.8) and color combinations in separate gallery slides.

---

## 🧩 8. Component Theme Specifications

```mermaid
flowchart TD
    subgraph Buttons
        BtnP["Primary Button<br/>Rose Gradient (#E8436E -> #CC3366)<br/>White Text, 12px Radius"]
        BtnS["Secondary Button<br/>White Background, Slate Border<br/>Rose Hover, Dark Text"]
        BtnD["Destructive Button<br/>Soft Red (#FEF2F2), Dark Red Text<br/>Red Border (#FECACA)"]
    end
    subgraph Cards
        PCard["Product Card<br/>White Background, Subtle Border (#E2E8F0)<br/>12-16px Radius, Square Image"]
        DCard["Dashboard KPI Card<br/>Sapphire Accent (#2563EB)<br/>Tabular Numerals, Clean Trend"]
    end
```

### Component Rules Summary

- **Primary Button:** Gradient `#E8436E` → `#CC3366` → `#B3245A`, white bold text, `8px` radius on Web, `12px` radius on Mobile.
- **Secondary Button:** Clean white surface, `#E2E8F0` border, `#0F172A` text, Rose hover tint.
- **Destructive Button:** `#FEF2F2` background, `#B91C1C` text, `#FECACA` border. Requires two-step confirmation for irreversible deletes.
- **Product Card:** White card with `12px` radius (Web) / `16px` radius (Mobile), 1:1 image, terracotta price tag, star rating, and heart favourite button.
- **Admin Data Table:** Muted `#F1F5F9` table headers, crisp `#E2E8F0` row dividers, tabular numerical alignment for currency and quantities.
- **Modal / Bottom Sheet:** Rounded top corners (`24px`), persistent close icon, backdrop blur overlay (`rgba(15, 23, 42, 0.4)`).

---

## 💻 9. Code Implementation Tokens

### CSS / SCSS / Tailwind Tokens

```css
:root {
  /* Sofiya Rose Brand */
  --color-primary-50:  #FFF0F3;
  --color-primary-100: #FFD6DE;
  --color-primary-200: #FFB3C2;
  --color-primary-300: #FF8099;
  --color-primary-400: #FF4D70;
  --color-primary-500: #E8436E; /* Canonical Brand CTA */
  --color-primary-600: #CC3366;
  --color-primary-700: #B3245A;
  --color-primary-800: #991A4D;
  --color-primary-900: #7A0D3C;

  /* Secondary & Accents */
  --color-secondary-500: #2563EB; /* Sapphire Blue */
  --color-accent-gold:   #D4AF37; /* Bangle Gold */
  --color-text-price:    #C25B3E; /* Terracotta */
  --color-promo-orange:  #EA580C;

  /* Surfaces & Text */
  --color-surface-bg:    #FAFAFA;
  --color-surface-card:  #FFFFFF;
  --color-surface-muted: #F1F5F9;
  --color-text-primary:  #0F172A;
  --color-text-secondary:#475569;
  --color-border-default:#E2E8F0;

  /* Typography */
  --font-display: 'Playfair Display', Georgia, serif;
  --font-body:    'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
  --font-mono:    'Fira Code', Menlo, Monaco, monospace;
}
```

### React Native Theme Object (`theme.ts`)

```typescript
export const theme = {
  colors: {
    primary: {
      50: '#FFF0F3',
      100: '#FFD6DE',
      500: '#E8436E', // Primary CTA
      600: '#CC3366',
      700: '#B3245A',
    },
    secondary: {
      500: '#2563EB', // Sapphire
    },
    accent: {
      gold: '#D4AF37',
      price: '#C25B3E',
      orange: '#EA580C',
    },
    surface: {
      bg: '#F8FAFC',
      card: '#FFFFFF',
      muted: '#F1F5F9',
    },
    text: {
      primary: '#0F172A',
      secondary: '#64748B',
      muted: '#94A3B8',
    },
    border: '#E2E8F0',
    status: {
      success: '#10B981',
      warning: '#F59E0B',
      danger: '#EF4444',
      info: '#3B82F6',
    },
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
    touchTarget: 44,
  },
  radii: {
    sm: 8,
    md: 12,
    lg: 16,
    sheet: 24,
  },
} as const;
```

---

## ✅ 10. Definition of Done for UI Work

1. [ ] **Token Verified:** No hardcoded arbitrary hex values in components; strictly import theme tokens.
2. [ ] **Typography Hierarchy:** Headings use `Playfair Display`, UI and body use `Inter`, SKUs use `Fira Code`.
3. [ ] **Touch Targets:** All interactive controls on mobile measure at least 44 × 44 pt.
4. [ ] **Contrast Compliance:** All text meets WCAG 2.2 AA (4.5:1 for normal, 3:1 for large text).
5. [ ] **States Designed:** Component has loading skeleton, active/hover, pressed, disabled, and error states.
6. [ ] **Square Ratio:** All product cards enforce 1:1 image aspect ratio.
7. [ ] **Hero Protection:** Product photography is uninterrupted by excessive text or ornamental washes.
