import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { MobileGlow } from "@/components/landing/mobile-glow";
import { SellerHeroGlow } from "@/components/landing/seller-hero-glow";
import { cn } from "@/lib/utils";
import { LANDING_PATH, type PortalSide } from "./paths";

interface AuthShellProps {
  /** Large heading on the left panel (the admin panel shows only the logo). */
  panelTitle?: string;
  panelDescription?: string;
  /** Optional onboarding steps under the panel text. The first step is the current one. */
  steps?: readonly string[];
  /** Form heading (the page's h1). */
  title: string;
  description?: string;
  /**
   * Panel colours: buyer = blue landing palette; seller = seller orange palette (Figma "Seller – Sign up"). Same hero texture.
   * Admin (6 Dec 2026): the whole page dark (the admin sidebar's black), the panel with the Admin Console gradient and only the logo.
   */
  side?: "buyer" | "seller" | "admin";
  children: ReactNode;
}

/**
 * Two-column auth layout from Figma "Buyer – Sign up / Log in (Light)":
 * a white panel with the aurora on the left, the form centred on the right.
 * Below `lg` the panel is hidden and the form takes the full width.
 */
export function AuthShell({ panelTitle, panelDescription, steps, title, description, side = "buyer", children }: AuthShellProps) {
  const admin = side === "admin";
  return (
    <div className={cn("grid min-h-dvh grid-cols-[minmax(0,1fr)] lg:h-dvh lg:grid-cols-[640fr_784fr] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden lg:py-4 lg:pl-4", admin && "bg-sidebar-bg text-white")}>
      <aside
        className={cn(
          "relative hidden overflow-hidden rounded-[24px] border bg-canvas lg:grid lg:h-full lg:grid-rows-[minmax(56px,3fr)_auto_minmax(32px,1fr)]",
          side === "buyer" ? "border-glass-edge" : admin ? "border-white/6 bg-sidebar-bg" : "border-black/6",
        )}
      >
        {admin ? <AdminTexture /> : <HeroTexture side={side} />}

        <div className={cn("relative flex flex-col items-center px-6 text-center", admin ? "row-span-3 justify-center" : "row-start-2")}>
          {admin ? <AdminMark tone="light" size="large" /> : <MuhrakLogo side={side} />}
          {panelTitle ? <p className="mt-7 text-[40px] leading-[normal] tracking-[-0.02em] text-ink [@media(max-height:760px)]:mt-5 [@media(max-height:760px)]:text-[32px]">{panelTitle}</p> : null}
          {panelDescription ? <p className="mt-3.5 w-[330px] text-base leading-normal text-ink-secondary">{panelDescription}</p> : null}
          {steps ? (
            <ol className="mt-9 flex w-[320px] flex-col gap-2.5 text-left [@media(max-height:760px)]:mt-6 [@media(max-height:760px)]:gap-2">
              {steps.map((step, index) => {
                const current = index === 0;
                return (
                  <li
                    key={step}
                    aria-current={current ? "step" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-[12px] px-4 py-3.5 text-sm leading-[normal]",
                      current ? "bg-ink font-medium text-white" : "bg-black/4 text-ink-secondary",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-[22px] shrink-0 items-center justify-center rounded-full text-[11px] font-medium text-ink",
                        current ? "bg-white" : "bg-black/8",
                      )}
                    >
                      {index + 1}
                    </span>
                    {step}
                  </li>
                );
              })}
            </ol>
          ) : null}
        </div>
      </aside>

      <main className="relative flex items-center justify-center overflow-hidden px-4 py-12 lg:min-h-0 lg:items-start lg:overflow-y-auto">
        {/* Phones (panel hidden): the same top band as the mobile landing hero, in this side palette. */}
        {/* Seller: the seller hero's own glows (developer request, 7 Dec 2026). */}
        {admin ? <AdminMobileGlow /> : side === "seller" ? <SellerHeroGlow className="lg:hidden" /> : <MobileGlow edge="top" className="h-[300px]" palette={side} />}
        <div className="relative flex w-full max-w-[420px] flex-col items-center lg:my-auto">
          <div className="mb-8 lg:hidden">{admin ? <AdminMark tone="light" /> : <MuhrakLogo side={side} large />}</div>
          <h1 className={cn("text-center text-[32px] leading-[normal] tracking-[-0.02em]", admin ? "text-white" : "text-ink")}>{title}</h1>
          {description ? <p className="mt-2.5 text-center text-sm leading-[normal] text-ink-tertiary">{description}</p> : null}
          <div className="mt-7 w-full">{children}</div>
        </div>
      </main>
    </div>
  );
}

/**
 * Panel background (both sides): the landing hero's texture (Figma hero aurora
 * arcing around the light dome; blue for buyers, seller orange for sellers) scaled to the 640 px
 * panel (hero geometry scaled 0.62 wide × 1.15 tall), centred: aurora 2480×1180 at
 * (-520,-610) and dome 1970×1420 at (-265,-40) on the 1440 px canvas.
 */
/** Width follows the 640 px panel; height is stretched because the panel is tall, so the colour arcs down its sides as on the hero. */
const HERO_SCALE_X = 0.62;
const HERO_SCALE_Y = 1.15;
function heroLayer(x: number, y: number, w: number, h: number) {
  return { left: `calc(50% + ${(x - 720) * HERO_SCALE_X}px)`, top: y * HERO_SCALE_Y, width: w * HERO_SCALE_X, height: h * HERO_SCALE_Y };
}

function HeroTexture({ side }: { side: "buyer" | "seller" }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <Image
        src={side === "seller" ? "/auth/seller-hero-aurora.svg" : "/landing/hero-aurora.svg"} alt="" width={2480} height={1180} priority className="absolute max-w-none" style={heroLayer(-520, -610, 2480, 1180)} />
      <Image src="/landing/hero-dome.svg" alt="" width={1970} height={1420} priority className="absolute max-w-none" style={heroLayer(-265, -40, 1970, 1420)} />
    </div>
  );
}

/**
 * Admin panel background (6 Dec 2026): the admin sidebar's near-black with a
 * soft light in the Admin Console gradient (orange, pink, purple) rising from
 * the bottom, a faint dome edge and a fine grid, so the staff login is clearly
 * not the buyer or seller one. Gradients only, no images.
 */
function AdminTexture() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage: "linear-gradient(rgba(255,255,255,0.9) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.9) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
          maskImage: "radial-gradient(70% 55% at 50% 35%, black 0%, transparent 75%)",
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background: [
            "radial-gradient(55% 38% at 18% 100%, rgba(255,138,61,0.55) 0%, rgba(255,138,61,0) 70%)",
            "radial-gradient(50% 40% at 55% 104%, rgba(224,69,127,0.50) 0%, rgba(224,69,127,0) 72%)",
            "radial-gradient(55% 42% at 92% 96%, rgba(123,47,211,0.60) 0%, rgba(123,47,211,0) 72%)",
            "radial-gradient(60% 30% at 50% 0%, rgba(123,47,211,0.18) 0%, rgba(123,47,211,0) 70%)",
          ].join(","),
        }}
      />
      <div className="absolute -bottom-[62%] left-1/2 aspect-square w-[150%] -translate-x-1/2 rounded-full border border-white/10 bg-sidebar-bg/40 shadow-[0_-30px_120px_-40px_rgba(224,69,127,0.45)]" />
    </div>
  );
}

/** Phones (panel hidden): a soft band of the admin gradient at the top of the form. */
function AdminMobileGlow() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 h-[260px] lg:hidden"
      style={{
        background: [
          "radial-gradient(45% 70% at 15% 0%, rgba(255,138,61,0.22) 0%, rgba(255,138,61,0) 70%)",
          "radial-gradient(45% 70% at 55% 0%, rgba(224,69,127,0.18) 0%, rgba(224,69,127,0) 70%)",
          "radial-gradient(45% 70% at 92% 0%, rgba(123,47,211,0.22) 0%, rgba(123,47,211,0) 70%)",
        ].join(","),
      }}
    />
  );
}

/**
 * Muhrak logo with the "Admin Console" label in the admin gradient. Not a link:
 * the staff login never sends anyone to the public site.
 */
function AdminMark({ tone, size = "normal" }: { tone: "light" | "dark"; size?: "normal" | "large" }) {
  const large = size === "large";
  return (
    <div className={cn("flex flex-col items-center", large ? "gap-3" : "gap-2")}>
      <Image
        src={tone === "light" ? "/portal/muhrak-logo-white.svg" : "/auth/muhrak-logo.svg"}
        alt="Muhrak"
        width={large ? 190 : 132}
        height={large ? 36 : 25}
        priority
      />
      <p className={cn("bg-admin-gradient bg-clip-text leading-[normal] font-extrabold text-transparent italic", large ? "text-lg" : "text-[13px]")}>Admin Console</p>
    </div>
  );
}

/**
 * `large`: the phone header above the form (developer request, 8 Dec 2026: a little bigger, about 15%).
 * Goes to the home of this side (developer report, 12 Dec 2026: the seller login and sign-up
 * logo opened the buyer home): buyer `/`, seller `/sell`.
 */
function MuhrakLogo({ side, large = false }: { side: PortalSide; large?: boolean }) {
  return (
    <Link href={LANDING_PATH[side]} aria-label="Muhrak home" className="flex rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <Image src="/auth/muhrak-logo.svg" alt="Muhrak" width={156.357} height={29.8588} priority className={large ? "h-auto w-[180px]" : undefined} />
    </Link>
  );
}

/** "Or" divider between the social buttons and the email form. */
export function OrDivider() {
  return (
    <div className="flex items-center gap-3.5" role="separator">
      <span className="h-px flex-1 bg-black/10" />
      <span className="text-xs leading-[normal] text-ink-tertiary">Or</span>
      <span className="h-px flex-1 bg-black/10" />
    </div>
  );
}

/**
 * "Continue with Google", buyers only (3 Dec 2026; the seller side signs in
 * with a work email). A plain link: the API sends the browser to Google and
 * back to /buyer/login?google=done. `next` is where to go afterwards.
 */
export function GoogleButton({ next }: { next?: string | null }) {
  const href = `/api/v1/auth/google/start${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  return (
    <a
      href={href}
      className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-black/22 text-sm leading-[normal] font-medium text-ink transition-colors outline-none hover:bg-black/4 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Image src="/auth/google.svg" alt="" width={16} height={16} />
      Continue with Google
    </a>
  );
}

/** Pill-shaped primary submit button. */
export const primaryButtonClass =
  "flex h-[50px] w-full items-center justify-center rounded-full bg-ink text-[15px] leading-[normal] font-medium text-white transition-opacity outline-none hover:opacity-90 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-60";





