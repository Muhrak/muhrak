import Image from "next/image";
import type { CSSProperties } from "react";
import { SIGNUP_PATH } from "@/features/auth/paths";
import type { FaqItem } from "./faq-accordion";
import { AiFeature, Benefits, Cta, Faq, Footer, heroUnit, onCanvas, SiteNav, StatsStrip } from "./sections";
import { SellerHeroAction } from "./seller-email-capture";
import { SellerHeroGlow } from "./seller-hero-glow";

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

// ---------------------------------------------------------------- hero (285:13)

function Hero() {
  return (
    // Phones and tablets: full-screen hero with the mobile bands in the seller palette.
    // Desktop (lg+): the Figma frame, 820 px high.
    // Desktop: as tall as the screen, at most the Figma 820 px. On shorter screens the
    // spacing, headline, logo wall and glows shrink with --hv / --uy so the whole hero
    // fits on the first screen; at 820 px+ every value is the exact Figma one.
    <section
      className="relative flex min-h-[100svh] flex-col bg-canvas lg:block lg:h-[min(820px,max(640px,100svh))] lg:min-h-0 lg:[--hv:calc((100svh-84px)/736)] lg:[--uy:min(1px,calc(100svh/820))]"
      style={{ "--ux": heroUnit["--ux" as keyof typeof heroUnit] } as CSSProperties}
    >
      {/* Phones and tablets: the desktop glows laid out for a tall screen (shared with the seller menu and login). */}
      <SellerHeroGlow className="lg:hidden" />
      {/*
        Desktop decorations at their Figma positions (each SVG includes its
        blur margin): orange 1840×620 at (-200,360), amber 1200×300 at
        (120,560), blue 520×620 at (1180,40), blue-left 420×360 at (-120,640),
        then the dome 1080×760 at (180,-260), light canvas instead of dark.
      */}
      <div aria-hidden className="pointer-events-none absolute inset-0 hidden overflow-hidden lg:block">
        <Image src="/sell/hero-glow-orange.svg" alt="" width={2180} height={960} priority className="absolute max-w-none" style={onCanvas(-370, 190, 2180, 960)} />
        <Image src="/sell/hero-glow-amber.svg" alt="" width={1440} height={540} priority className="absolute max-w-none" style={onCanvas(0, 440, 1440, 540)} />
        <Image src="/sell/hero-glow-blue.svg" alt="" width={860} height={960} priority className="absolute max-w-none" style={onCanvas(1010, -130, 860, 960)} />
        <Image src="/sell/hero-glow-blue-left.svg" alt="" width={740} height={680} priority className="absolute max-w-none" style={onCanvas(-280, 480, 740, 680)} />
        <Image src="/sell/hero-dome.svg" alt="" width={1300} height={980} priority className="absolute max-w-none" style={onCanvas(70, -370, 1300, 980)} />
      </div>

      <SiteNav side="seller" />

      {/* Figma y positions: eyebrow 170, headline 212, text 400, email 488, note 566 (nav is 84 px). The made-up seller wordmarks under them were removed (developer request, 7 Dec 2026). */}
      <div className="relative flex flex-1 flex-col items-center justify-center px-4 pb-[8svh] text-center lg:block lg:pt-[min(150px,calc(150*var(--hv)))] lg:pb-0">
        <p className="hidden text-[13px] leading-[1.3] tracking-[0.06em] text-[rgba(74,77,89,0.9)] sm:block">SELL ON OMAN’S SPARE PARTS MARKETPLACE</p>
        <h1 className="mx-auto max-w-[1000px] sm:mt-6 bg-linear-to-b from-ink via-[#292b36] via-55% to-[#737585] bg-clip-text text-[40px] leading-none font-medium tracking-[-0.04em] text-transparent max-sm:text-[36px] max-sm:leading-[1.05] sm:text-[56px] lg:mt-[min(25px,calc(25*var(--hv)))] lg:text-[min(80px,calc(80*var(--hv)))]">
          <span className="block">Grow your parts business,</span>
          <span className="block">sell across Oman.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-[760px] text-base leading-[1.5] text-ink-secondary lg:mt-[min(28px,calc(28*var(--hv)))] lg:text-[17px]">
          Workshops, fleets and contractors search Muhrak for parts every day.
          {/* Phones: the first sentence only. */}
          <br className="hidden sm:block" /> <span className="hidden sm:inline">One seller account puts your store in front of them.</span>
        </p>
        <SellerHeroAction className="mx-auto mt-8 lg:mt-[min(37px,calc(37*var(--hv)))]" />
        <p className="mt-5 hidden text-[13px] leading-[1.3] text-ink-tertiary sm:block lg:mt-[min(20px,calc(20*var(--hv)))]">No listing fees · Free seller dashboard · Live in 24 hours</p>

      </div>
    </section>
  );
}
