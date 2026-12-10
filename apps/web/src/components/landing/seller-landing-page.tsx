import { Check, ChevronDown, ImagePlus } from "lucide-react";
import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import { SIGNUP_PATH } from "@/features/auth/paths";
import { cn } from "@/lib/utils";
import type { FaqItem } from "./faq-accordion";
import { AiFeature, Benefits, Cta, Faq, Footer, heroUnit, onCanvas, SiteNav, StatsStrip } from "./sections";
import { SellerHeroAction } from "./seller-hero-action";

/**
 * Seller landing page: Figma "Seller – Landing" (node 285:12), converted
 * to light (developer decision, 11 Nov 2026) the same way the buyer
 * "(Light)" frame converts the dark one: canvas background, dark text,
 * frosted white cards, dark domes become the light canvas, white buttons
 * become ink. Layout, sizes, copy and the seller palette (orange #FF5A1F,
 * amber #FF7A2E, burnt orange #C2410C, blue #2B7BD8) follow the frame.
 */

const START_SELLING = SIGNUP_PATH.seller;

const SELLER_FAQ: FaqItem[] = [
  {
    question: "Who can sell on Muhrak?",
    answer:
      "Manufacturers, distributors and parts sellers registered in Oman. Create a seller account, add your company details and start listing in minutes.",
  },
  {
    question: "How do quote requests reach me?",
    answer:
      "When a buyer asks for a part you sell, the request arrives in your RFQ Inbox and by email. Reply with your price and delivery time, then agree the details with the buyer in chat.",
  },
  {
    question: "How are sellers verified?",
    answer:
      "You upload your commercial registration, VAT certificate, owner ID and bank proof. Our team reviews them, and once approved your store shows as verified.",
  },
  {
    question: "Where can I sell?",
    answer: "Buyers all over Oman.",
  },
  {
    question: "Does it cost anything to start?",
    answer: "No. There are no listing fees and the seller dashboard is free. Buyers pay you directly for their orders.",
  },
];

export function SellerLandingPage() {
  return (
    <div className="relative flex flex-1 flex-col bg-canvas font-sans text-ink">
      <Hero />
      <StatsStrip
        stats={[
          { label: "COVERAGE", value: "All of Oman" },
          { label: "PAYMENT", value: "Cash on delivery" },
          { label: "QUOTE REQUESTS", value: "Muhrak AI" },
          { label: "LISTING FEES", value: "Zero to start" },
        ]}
      />
      <Benefits
        id="why-sell"
        chip={{
          icon: (
            <span
              aria-hidden
              className="icon-mask inline-block size-3.5 text-ink"
              style={{ "--icon": "url(/sell/store.svg)" } as CSSProperties}
            />
          ),
          label: "Why sell on Muhrak",
        }}
        intro="Reach buyers who are already searching, and turn their requests into orders without cold calls."
        cards={[
          { title: "Get quote requests", text: "Muhrak AI sends you buyers who need the exact parts you stock." },
          { title: "Verified storefront", text: "A company profile that builds trust with workshops and fleets." },
          { title: "One dashboard", text: "Reply to requests, manage products and track orders in one place." },
          { title: "Across Oman", text: "Sell to buyers all over Oman from a single seller account." },
        ]}
        glass={{
          0: { src: "/sell/glass-price-tag.png", x: -70, y: 220, size: 250 },
          2: { src: "/sell/glass-parcel.png", x: 30, y: 290, size: 240 },
          3: { src: "/sell/glass-storefront.png", x: 140, y: 120, size: 230 },
        }}
        aurora="/sell/benefits-aurora.svg"
        dome="/sell/benefits-dome.svg"
        cardEdge="border-black/10"
      />
      <AiFeature
        side="seller"
        card={{ label: "Quote requests", value: "Sent to you", note: "For the parts you stock", button: "Reply" }}
        glow="/sell/ai-glow.svg"
        cardEdge="border-black/11"
        heading={["Buyers snap a part,", "you get the request."]}
        text="Muhrak AI identifies the part from the buyer’s photo and sends the request straight to sellers who stock it. Reply with your price in seconds."
        cta={{ href: START_SELLING, label: "Start selling now" }}
      />
      <Faq items={SELLER_FAQ} contact="Have another question? Talk to our seller team." />
      <Cta
        // Points to the other side (developer request, 30 Nov 2026): the seller CTAs are already above.
        heading={["Looking for a part?", "Buy on Muhrak."]}
        text="Snap a photo, get quotes from verified sellers in Oman."
        button={{ href: "/", label: "Find a part" }}
        // Buyer tone: the buyer landing's Muhrak AI blue glow.
        glow="soft"
        aurora="/landing/cta-aurora.svg"
        cardEdge="border-glass-edge"
      />
      <Footer side="seller" />
    </div>
  );
}

// ---------------------------------------------------------------- hero

/**
 * Seller hero (10 Dec 2026, developer request): the layout of a big-platform
 * seller hero, built only from Muhrak's own pieces. Seller Centre cards
 * (Add product, a quote request, a confirmed cash order) float behind the
 * headline, softened by a canvas wash so the words stay readable; an italic
 * Albert Sans line in the seller gradient; a large headline; one orange
 * button. Light, so the site nav is unchanged. Phones show the text, the
 * button and one card. The cards are illustrations of the product, not data.
 */
function Hero() {
  return (
    <section
      className="relative flex min-h-[100svh] flex-col overflow-hidden bg-canvas lg:h-[min(820px,max(640px,100svh))] lg:min-h-0 lg:[--hv:calc((100svh-84px)/736)] lg:[--uy:min(1px,calc(100svh/820))]"
      style={{ "--ux": heroUnit["--ux" as keyof typeof heroUnit] } as CSSProperties}
    >
      {/* Warm seller light, low and soft (the old hero's glows, toned down). */}
      <div aria-hidden className="pointer-events-none absolute inset-0 hidden opacity-55 lg:block">
        <Image src="/sell/hero-glow-orange.svg" alt="" width={2180} height={960} priority className="absolute max-w-none" style={onCanvas(-370, 330, 2180, 960)} />
      </div>

      {/* Desktop: the Seller Centre scene, anchored to the sides of a 1440 px stage. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 hidden select-none lg:block">
        <div className="absolute top-[11%] left-[max(-20px,calc(50%-700px))] w-[330px] rotate-[-4deg]">
          <QuoteRequestCard />
        </div>
        <div className="absolute top-[70%] left-[max(20px,calc(50%-610px))] w-[300px] rotate-[2deg]">
          <OrderCard />
        </div>
        <div className="absolute top-[55%] right-[max(-260px,calc(50%-840px))] w-[480px] rotate-[3deg]">
          <AddProductCard />
        </div>
      </div>

      {/* Canvas wash: clears the middle for the words, fades the cards into the page. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 hidden lg:block"
        style={{
          background:
            "radial-gradient(ellipse 36% 40% at 50% 50%, var(--color-canvas) 0%, color-mix(in srgb, var(--color-canvas) 94%, transparent) 50%, color-mix(in srgb, var(--color-canvas) 45%, transparent) 80%, color-mix(in srgb, var(--color-canvas) 12%, transparent) 100%), linear-gradient(to bottom, transparent 70%, color-mix(in srgb, var(--color-canvas) 70%, transparent) 100%)",
        }}
      />

      <SiteNav side="seller" />

      <div className="relative flex flex-1 flex-col items-center justify-center px-5 pb-[6svh] text-center lg:pb-[min(40px,calc(40*var(--hv)))]">
        <p className="bg-seller-gradient bg-clip-text pr-1 font-portal text-[17px] leading-[1.3] font-bold text-transparent italic sm:text-xl lg:text-[min(24px,calc(24*var(--hv)))]">
          AI-powered spare parts marketplace
        </p>
        <h1 className="mx-auto mt-4 max-w-[1100px] text-[40px] leading-[1.04] font-medium tracking-[-0.04em] text-ink sm:text-[60px] lg:mt-[min(22px,calc(22*var(--hv)))] lg:text-[min(84px,calc(84*var(--hv)))]">
          <span className="block">Grow your parts business</span>
          <span className="block">
            with buyers on <span className="font-bold">Muhrak</span>
          </span>
        </h1>
        <p className="mx-auto mt-5 max-w-[640px] text-base leading-[1.5] text-ink-secondary sm:text-lg lg:mt-[min(26px,calc(26*var(--hv)))] lg:text-[19px]">
          One free seller account. Quote requests from Muhrak AI.
          <br className="hidden sm:block" /> Turn your local stock into orders across Oman.
        </p>
        <SellerHeroAction className="mt-8 lg:mt-[min(40px,calc(40*var(--hv)))]" />

        {/* Phones and tablets: one card under the button, so the scene still reads. */}
        <div aria-hidden className="pointer-events-none mt-12 w-full max-w-[330px] rotate-[-2deg] select-none lg:hidden">
          <QuoteRequestCard />
        </div>
      </div>
    </section>
  );
}

const heroCard = "rounded-[20px] bg-white p-5 text-left shadow-[0_0_0_1px_rgba(10,11,18,0.06),0_24px_48px_-24px_rgba(10,11,18,0.28)]";

/** Seller Centre "Add product", filled in. */
function AddProductCard() {
  return (
    <div className={cn(heroCard, "p-6")}>
      <div className="flex items-center justify-between">
        <span className="text-[17px] font-semibold text-ink">Add product</span>
        <span className="rounded-full bg-black/[0.05] px-2.5 py-1 text-[12px] font-medium text-ink-tertiary">Draft</span>
      </div>
      <div className="mt-5 flex gap-2.5">
        <PartTile src="/landing/glass-gear-light.png" />
        <PartTile src="/landing/glass-piston-light.png" />
        <span className="flex size-[68px] items-center justify-center rounded-[14px] border border-dashed border-black/15 text-ink-placeholder">
          <ImagePlus className="size-5" strokeWidth={1.6} />
        </span>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-4">
        <FakeField label="Part name" className="col-span-2">
          Hydraulic pump
        </FakeField>
        <FakeField label="Category" select>
          Hydraulics
        </FakeField>
        <FakeField label="Condition" select>
          New
        </FakeField>
        <FakeField label="Price">
          <span>145.000</span>
          <span className="ml-auto text-ink-tertiary">OMR</span>
        </FakeField>
        <FakeField label="Availability" select>
          In stock
        </FakeField>
      </div>
      <div className="mt-6 flex justify-end">
        <span className="rounded-full bg-seller-orange px-5 py-2.5 text-[14px] font-semibold text-white">Publish</span>
      </div>
    </div>
  );
}

/** A quote request as it arrives in the RFQ Inbox. */
function QuoteRequestCard() {
  return (
    <div className={heroCard}>
      <div className="flex items-center gap-2 text-[13px] font-medium text-seller-orange">
        <span className="size-2 rounded-full bg-seller-orange" />
        New quote request
      </div>
      <div className="mt-3.5 flex items-center gap-3.5">
        <PartTile src="/landing/glass-bearing-light.png" />
        <div className="min-w-0">
          <p className="truncate text-[16px] font-semibold text-ink">Track roller</p>
          <p className="mt-0.5 truncate text-[13px] text-ink-tertiary">Excavator · Qty 4</p>
          <p className="mt-0.5 truncate text-[13px] text-ink-tertiary">Sohar · needed in 3 days</p>
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <span className="flex-1 rounded-full bg-ink py-2.5 text-center text-[14px] font-semibold text-white">Send quote</span>
        <span className="rounded-full bg-black/[0.05] px-4 py-2.5 text-[14px] font-medium text-ink-secondary">Chat</span>
      </div>
    </div>
  );
}

/** An order confirmed for cash on delivery. */
function OrderCard() {
  return (
    <div className={cn(heroCard, "flex items-center gap-3.5 py-4")}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-success/12 text-success">
        <Check className="size-5" strokeWidth={2.4} />
      </span>
      <div className="min-w-0">
        <p className="text-[15px] font-semibold text-ink">Order confirmed</p>
        <p className="mt-0.5 text-[13px] text-ink-tertiary">Cash on delivery · 145.000 OMR</p>
      </div>
    </div>
  );
}

function PartTile({ src }: { src: string }) {
  return (
    <span className="relative size-[68px] shrink-0 overflow-hidden rounded-[14px] border border-black/8 bg-linear-to-b from-white to-[#f1f1f5]">
      <Image src={src} alt="" fill sizes="68px" className="object-contain p-1.5" />
    </span>
  );
}

function FakeField({ label, select, className, children }: { label: string; select?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <p className="text-[12px] font-medium text-ink-tertiary">{label}</p>
      <div className="mt-1.5 flex h-10 items-center gap-2 rounded-[10px] bg-black/[0.04] px-3 text-[14px] text-ink">
        {children}
        {select ? <ChevronDown className="ml-auto size-4 text-ink-tertiary" strokeWidth={2} /> : null}
      </div>
    </div>
  );
}
