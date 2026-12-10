"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Suspense, use } from "react";
import { browser } from "react-dom";
import { HOME_PATH, SIGNUP_PATH } from "@/features/auth/paths";
import { useSession } from "@/features/auth/session";
import { cn } from "@/lib/utils";

const buttonClass =
  "group inline-flex h-14 items-center justify-center gap-2 rounded-full bg-seller-orange px-8 text-[17px] leading-none font-semibold whitespace-nowrap text-white shadow-[0_14px_32px_-14px_rgba(255,90,31,0.9)] outline-none transition-[filter,transform] hover:brightness-105 active:translate-y-px focus-visible:ring-3 focus-visible:ring-seller-orange/40";

/**
 * Seller hero action (10 Dec 2026, developer request: one button, like the
 * reference): "Start selling now" opens seller sign-up. A signed-in SELLER
 * gets "Go to Seller Centre" instead (developer decision, 14 Nov 2026).
 * A signed-in buyer counts as a visitor here (strict isolation rule). The
 * server render and first paint show "Start selling now"; the session is
 * read in the browser.
 */
export function SellerHeroAction({ className }: { className?: string }) {
  return (
    <Suspense fallback={<HeroButton href={SIGNUP_PATH.seller} label="Start selling now" className={className} />}>
      <SellerHeroActionForSession className={className} />
    </Suspense>
  );
}

function SellerHeroActionForSession({ className }: { className?: string }) {
  use(browser("The session is stored in localStorage."));
  const session = useSession("seller");
  return session ? (
    <HeroButton href={HOME_PATH.seller} label="Go to Seller Centre" className={className} />
  ) : (
    <HeroButton href={SIGNUP_PATH.seller} label="Start selling now" className={className} />
  );
}

function HeroButton({ href, label, className }: { href: string; label: string; className?: string }) {
  return (
    <Link href={href} className={cn(buttonClass, className)}>
      {label}
      <ArrowRight aria-hidden className="size-[18px] transition-transform group-hover:translate-x-0.5" strokeWidth={2.2} />
    </Link>
  );
}
