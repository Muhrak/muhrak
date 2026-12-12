"use client";

import { Footer, SiteNav } from "@/components/landing/sections";
import { GARAGE_POST_DAYS } from "@/schemas";
import { AllPosts, GarageRail } from "./garage-board";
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
      <div className="mx-auto w-full max-w-[1120px] px-4 pt-10 pb-24 font-ai sm:px-8 sm:pt-16 lg:pb-[120px]">
        <header className="max-w-[640px]">
          <h1 className="text-[34px] leading-[1.12] font-medium tracking-[-0.03em] sm:text-[44px]">Garage</h1>
          <p className="mt-4 text-[17px] leading-[1.6] text-ink-secondary">
            Parts buyers are looking for and could not find on Muhrak. Have one? Open the post and reply &ldquo;I have this part&rdquo; to send your
            quote in chat. Verified sellers only.
          </p>
        </header>
        {/* The same forum-style feed and side panel as the buyer Garage (developer request, 12 Dec 2026). */}
        <section aria-label="Garage posts" className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0">
            <AllPosts basePath={GARAGE_HOME.seller} />
          </div>
          <GarageRail>
            <p>
              Posts stay open for {GARAGE_POST_DAYS} days, or until the buyer closes them. Only the buyer&rsquo;s first name and city are shown; you
              talk in Muhrak Messages.
            </p>
          </GarageRail>
        </section>
      </div>
      <Footer side="seller" />
    </main>
  );
}
