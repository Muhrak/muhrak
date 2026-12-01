"use client";

import { Footer, SiteNav } from "@/components/landing/sections";
import { AllPosts } from "./garage-board";
import { GARAGE_HOME } from "./post-page";

/**
 * /sell/garage: the SELLER Garage (developer request, 1 Dec 2026; the buyer
 * one is /garage). Open posts of parts buyers could not find on Muhrak; a
 * post opens /sell/garage/[id], where a verified seller replies "I have this
 * part". No posting and no "My posts" here: those are the buyer's.
 */
export function SellerGarageBoard() {
  return (
    <main className="flex flex-1 flex-col bg-canvas text-ink">
      <SiteNav side="seller" current="Garage" />
      <div className="mx-auto w-full max-w-[1320px] px-4 pt-10 pb-24 font-ai sm:px-8 sm:pt-16 lg:pb-[120px]">
        <header className="max-w-[640px]">
          <h1 className="text-[34px] leading-[1.12] font-medium tracking-[-0.03em] sm:text-[44px]">Garage</h1>
          <p className="mt-4 text-[17px] leading-[1.6] text-ink-secondary">
            Parts buyers are looking for and could not find on Muhrak. Have one? Open the post and reply &ldquo;I have this part&rdquo; to send your
            quote in chat. Verified sellers only.
          </p>
        </header>
        <section aria-label="Garage posts" className="mt-10">
          <AllPosts basePath={GARAGE_HOME.seller} />
        </section>
      </div>
      <Footer side="seller" />
    </main>
  );
}
