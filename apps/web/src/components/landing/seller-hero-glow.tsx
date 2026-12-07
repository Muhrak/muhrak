import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * Seller side on phones and tablets (developer request, 7 Dec 2026): the
 * desktop hero glows themselves (orange #FF5A1F, amber #FF7A2E, blue
 * #2B7BD8, deep blue #2B5FB8), laid out for a tall screen as on desktop:
 * light top, blue on the right, orange rising from the bottom with amber
 * over it and deep blue in the bottom-left corner. Used by the /sell hero,
 * the seller menu and the seller login and sign-up pages, so they match.
 */
export function SellerHeroGlow({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <Image src="/sell/hero-glow-blue.svg" alt="" width={860} height={960} priority className="absolute max-w-none" style={{ right: -330, top: -40, width: 560, height: 625 }} />
      <Image src="/sell/hero-glow-orange.svg" alt="" width={2180} height={960} priority className="absolute max-w-none" style={{ left: "calc(50% - 650px)", bottom: -110, width: 1300, height: 573 }} />
      <Image src="/sell/hero-glow-amber.svg" alt="" width={1440} height={540} priority className="absolute max-w-none" style={{ left: "calc(50% - 432px)", bottom: -10, width: 864, height: 324 }} />
      <Image src="/sell/hero-glow-blue-left.svg" alt="" width={740} height={680} priority className="absolute max-w-none" style={{ left: -230, bottom: -170, width: 444, height: 408 }} />
    </div>
  );
}
