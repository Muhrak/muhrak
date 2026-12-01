import Link from "next/link";
import type { ReactNode } from "react";
import { SIGNUP_PATH } from "@/features/auth/paths";
import { cn } from "@/lib/utils";
import { ORDER_LIMITS, RFQ_EXPIRY_DAYS } from "@/schemas";
import { Footer, outlinePill, SiteNav, solidPill } from "./sections";

/**
 * Seller nav pages (developer request, 1 Dec 2026): "How to sell" and
 * "Pricing". Every statement here describes what the platform really does;
 * the time limits come from the shared schemas, so they stay in step with
 * the API.
 */

const START_SELLING = SIGNUP_PATH.seller;

function SellerInfoShell({ current, title, intro, children }: { current: string; title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas font-sans text-ink">
      <SiteNav side="seller" current={current} />
      <main className="mx-auto w-full max-w-[880px] flex-1 px-4 pt-10 pb-24 sm:pt-16">
        <h1 className="text-[34px] leading-[1.12] font-medium tracking-[-0.03em] sm:text-[48px]">{title}</h1>
        <div className="mt-4 max-w-[640px] text-[17px] leading-[1.6] text-ink-secondary">{intro}</div>
        {children}
      </main>
      <Footer side="seller" />
    </div>
  );
}

function Actions({ secondary }: { secondary: { href: string; label: string } }) {
  return (
    <div className="mt-12 flex flex-wrap items-center gap-3">
      <Link href={START_SELLING} className={solidPill}>
        Start selling now
      </Link>
      <Link href={secondary.href} className={outlinePill}>
        {secondary.label}
      </Link>
    </div>
  );
}

// ---------------------------------------------------------------- How to sell

const STEPS: { title: string; text: ReactNode }[] = [
  {
    title: "Create your seller account",
    text: "Sign up with your work email and enter the 6-digit code we email you. The seller account and dashboard are free.",
  },
  {
    title: "Add your company and get verified",
    text: "Fill in your company profile and upload your commercial registration, VAT certificate, owner ID and bank proof. The Muhrak team reviews them; once approved, your store shows as verified and buyers can find you.",
  },
  {
    title: "List your parts",
    text: "Add the parts you sell with photos, part numbers and the machines they fit. Buyers find them through search, Muhrak AI photo search and your storefront.",
  },
  {
    title: "Receive quote requests",
    text: (
      <>
        When a buyer asks for one of your parts, the request arrives in your RFQ Inbox and by email. A request stays open for {RFQ_EXPIRY_DAYS} days. You
        can also browse the <Link href="/sell/garage">Garage</Link>, where buyers post parts they could not find, and reply &ldquo;I have this part&rdquo;.
      </>
    ),
  },
  {
    title: "Send your quotation",
    text: "Talk to the buyer in chat, then send a quotation from the request: price per item, shipping, delivery time and how many days the offer is valid. Prices are in OMR.",
  },
  {
    title: "Confirm the order",
    text: `The buyer accepts your quotation and places a cash on delivery order. You have ${ORDER_LIMITS.sellerConfirmHours} hours to confirm or decline it; once you confirm, you see the delivery address.`,
  },
  {
    title: "Deliver and get paid",
    text: `Pack and ship the parts. The buyer pays you in cash when they arrive, and you mark the order delivered. It completes when the buyer confirms receipt, or ${ORDER_LIMITS.autoCompleteDays} days after delivery if no problem is reported.`,
  },
];

export function HowToSellPage() {
  return (
    <SellerInfoShell
      current="How to sell"
      title="How to sell on Muhrak"
      intro={
        <p>
          Muhrak brings you quote requests from workshops, fleets and contractors across the GCC. You agree the price with the buyer in chat, deliver the
          parts, and the buyer pays you in cash on delivery.
        </p>
      }
    >
      <ol className="mt-12 flex flex-col gap-3">
        {STEPS.map((step, index) => (
          <li key={step.title} className="flex gap-4 rounded-[20px] border border-black/8 bg-white p-5 sm:gap-6 sm:p-7">
            <span
              aria-hidden
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-medium text-white sm:size-10 sm:text-[15px]"
            >
              {index + 1}
            </span>
            <div className="min-w-0 pt-1">
              <h2 className="text-[19px] leading-[1.3] font-medium tracking-[-0.01em] sm:text-[21px]">{step.title}</h2>
              <p className="mt-2 text-[15px] leading-[1.6] text-ink-secondary [&_a]:text-ink [&_a]:underline sm:text-[16px]">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <Actions secondary={{ href: "/pricing", label: "See pricing" }} />
    </SellerInfoShell>
  );
}

// ---------------------------------------------------------------- Pricing

const FREE_ITEMS = [
  "Seller account and dashboard",
  "Verified company storefront",
  "Listing your parts",
  "Quote requests from buyers and the Garage",
  "Chat with buyers and quotations",
  "Order tracking",
];

export function PricingPage() {
  return (
    <SellerInfoShell
      current="Pricing"
      title="Pricing"
      intro={<p>Selling on Muhrak is free. There is no sign-up fee, no listing fee and no commission on your orders.</p>}
    >
      <section aria-labelledby="free-plan" className="mt-12 rounded-[24px] border border-black/8 bg-white p-6 sm:p-9">
        <p className="text-[13px] font-medium tracking-[0.06em] text-ink-tertiary uppercase">Seller account</p>
        <h2 id="free-plan" className="mt-2 text-[40px] leading-[1.1] font-medium tracking-[-0.03em] sm:text-[52px]">
          Free
        </h2>
        <p className="mt-2 text-[15px] text-ink-secondary">No monthly fee, no commission per order.</p>
        <div className="my-7 h-px bg-black/8" />
        <ul className="grid gap-3 sm:grid-cols-2">
          {FREE_ITEMS.map((item) => (
            <li key={item} className="flex items-start gap-3 text-[15px] leading-[1.5]">
              <Check />
              {item}
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-10 grid gap-3 sm:grid-cols-2">
        <InfoCard title="How you get paid">
          Buyers pay you directly, in cash on delivery. Muhrak does not hold your money and takes nothing from the sale.
        </InfoCard>
        <InfoCard title="If this changes">
          Muhrak does not charge sellers a fee for orders at this time. If that changes, we will tell you before it applies (see our{" "}
          <Link href="/terms">terms</Link>).
        </InfoCard>
      </div>
      <Actions secondary={{ href: "/how-to-sell", label: "How to sell" }} />
    </SellerInfoShell>
  );
}

function InfoCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-[20px] border border-black/8 bg-white p-6">
      <h2 className="text-[18px] leading-[1.3] font-medium">{title}</h2>
      <p className="mt-2 text-[15px] leading-[1.6] text-ink-secondary [&_a]:text-ink [&_a]:underline">{children}</p>
    </section>
  );
}

function Check() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className={cn("mt-0.5 size-5 shrink-0 text-ink")} fill="none">
      <circle cx="10" cy="10" r="9" className="fill-black/[0.05]" />
      <path d="M6.2 10.3l2.4 2.4 5.2-5.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
