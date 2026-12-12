import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";
import { buyerFill } from "./buttons";
import { BUYER_FAQ } from "./faq-accordion";
import { SoftGlow } from "./soft-glow";
import { AiFeature, Benefits, Cta, Faq, Footer, heroUnit, SiteNav, StatsStrip } from "./sections";

/**
 * Buyer landing page: Figma "Buyer – Landing v2 (Light)" (node 423:1138),
 * in the blue palette (refs/new ref blue.jpg). Layout pieces are shared with
 * the seller landing (sections.tsx).
 */

/** Text search (Day 8). The photo route (Muhrak AI) comes with the AI module. */
/** "Find a part" opens Muhrak AI photo search (developer request, 18 Nov 2026). */
const FIND_A_PART = "/ai";

export function LandingPage() {
  return (
    <div className="relative flex flex-1 flex-col bg-white font-sans text-ink">
      <Hero />
      <StatsStrip
        soft
        stats={[
          { label: "COVERAGE", value: "All of Oman" },
          { label: "SELLERS", value: "Verified by Muhrak" },
          { label: "PHOTO SEARCH", value: "Muhrak AI" },
          { label: "PAYMENT", value: "Cash on delivery" },
        ]}
      />
      <Benefits
        id="how-it-works"
        // Side icons (developer request, 12 Dec 2026): a shopping bag for buyers, a store for sellers.
        chip={{ icon: <ShoppingBag aria-hidden className="size-3.5 text-ink" strokeWidth={2} />, label: "Why buy on Muhrak" }}
        title="The right part, faster."
        intro="Find the right part from the right seller at the right price, without calling around."
        cards={[
          { title: "Snap a photo", text: "Not sure what it’s called? Muhrak AI identifies the part from a single photo." },
          { title: "Verified sellers", text: "Every manufacturer and distributor is checked before they can quote." },
          { title: "Compare quotes", text: "See prices and delivery times side by side, then choose the best." },
          { title: "Across Oman", text: "Sellers from Muscat to Salalah, so the part you need is never far away." },
        ]}
        glass={{
          0: { src: "/landing/glass-piston.png", x: -70, y: 220, size: 250 },
          2: { src: "/landing/glass-gear.png", x: 30, y: 290, size: 240 },
          // Phones: lower right, clear of the card text.
          3: { src: "/landing/glass-bearing.png", x: 140, y: 120, size: 230, phone: { x: 250, y: 165 } },
        }}
        aurora="/landing/benefits-aurora.svg"
        dome="/landing/benefits-dome.svg"
        cardEdge="border-glass-edge"
        soft
      />
      <AiFeature
        side="buyer"
        soft
        card={{ label: "Quotes from sellers", value: "Side by side", note: "Price and delivery for each", button: "Compare" }}
        glow="/landing/ai-glow.svg"
        cardEdge="border-glass-edge"
        heading={["Snap a part,", "get quotes in hours."]}
        text="Upload one photo. Muhrak AI identifies the part and sends your request to sellers who stock it."
        cta={{ href: "/ai", label: "Try Muhrak AI" }}
      />
      <Faq items={BUYER_FAQ} contact="Have another question? Contact our team." soft />
      <Cta
        // Points to the other side (developer request, 30 Nov 2026): the buyer CTAs are already above.
        heading={["Are you a seller?", "Sell your parts on Muhrak."]}
        text="Get quote requests from buyers across Oman who need parts today."
        button={{ href: "/sell", label: "Start selling" }}
        // Seller tone: the seller landing's orange aurora.
        glow="aurora"
        aurora="/sell/cta-aurora.svg"
        cardEdge="border-black/11"
        soft
        // "Start selling" in the seller orange: the card points to the seller side.
        buttonTone="orange"
      />
      <Footer side="buyer" soft />
    </div>
  );
}

// ---------------------------------------------------------------- hero (423:1139)

function Hero() {
  return (
    // Phones and tablets: a full-screen hero in the style of the developer reference
    // (refs/mobile view ref.jpg). Desktop (lg+): the Figma frame, 720 px high.
    <section className="relative flex h-[100svh] min-h-[620px] flex-col bg-white lg:block lg:h-[max(720px,100svh)] lg:min-h-0" style={heroUnit}>
      {/* The Muhrak AI soft glow (developer request, 18 Nov 2026) instead of the aurora arc: pale blue rising from the bottom.
          Desktop: the hero fills the whole window (at least the Figma 720 px), so the glow reaches the bottom edge. */}
      <SoftGlow strength={1.3} fill />

      <SiteNav side="buyer" />

      {/* Hero text in the style of the seller reference (developer request, 10 Dec 2026): a line
          in the buyer blues, a large headline, one short line, one filled button. The soft glow
          behind it is unchanged. The blue line is in the page's own font, upright and medium
          weight, so it blends with the headline and nav (developer request, 12 Dec 2026; was
          an italic bold Albert Sans line). */}
      <div className="relative flex flex-1 flex-col items-center justify-center px-5 pb-[10svh] text-center lg:flex-none lg:justify-start lg:pt-[96px] lg:pb-0">
        <p className="bg-linear-to-r from-sky-blue to-sky-periwinkle bg-clip-text text-[15px] leading-[1.3] font-medium tracking-[-0.01em] text-transparent sm:text-[17px] lg:text-xl">
          AI-powered spare parts marketplace
        </p>
        {/* Fonts as the "Are you a seller?" card (developer request, 10 Dec 2026): regular weight,
            first line ink, second line grey, grey text under it. */}
        <h1 className="mx-auto mt-4 max-w-[1100px] text-[40px] leading-[1.12] font-normal tracking-[-0.02em] sm:text-[60px] lg:mt-[22px] lg:text-[84px]">
          <span className="block text-ink">Find any spare part</span>
          <span className="block text-ink-tertiary">from sellers on Muhrak.</span>
        </h1>
        <p className="mx-auto mt-5 max-w-[640px] text-base leading-[1.5] text-ink-tertiary sm:text-lg lg:mt-[26px] lg:text-[19px]">
          Snap a photo and Muhrak AI identifies the part.
          <br className="hidden sm:block" /> Get quotes from verified sellers across Oman.
        </p>
        {/* Buyer blue pill (developer request, 10 Dec 2026), the size of the site's other primary buttons. */}
        <Link
          href={FIND_A_PART}
          className={cn("mt-8 inline-flex h-12 items-center justify-center rounded-full px-7 text-[15px] leading-[1.3] font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:mt-9", buyerFill)}
        >
          Find a part
        </Link>
      </div>
    </section>
  );
}

