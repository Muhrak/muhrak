"use client";

import { ArrowUpDown } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { SellerCard } from "@/schemas";
import { Footer, SiteNav } from "@/components/landing/sections";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { useSellerDirectory } from "./api";
import { SAMPLE_CARD } from "./sample-manufacturer";
import { Pagination } from "./parts";
import { Chip, SearchPill, SellerCardFace, softCard, softFocus, SoftHero } from "./soft";

/**
 * /sellers: the directory of verified sellers, in the Muhrak AI style
 * (developer requests, 18 and 29 Nov 2026). Placement from a catalog
 * reference (6 Dec 2026): the site nav, only the title centred, the
 * category chips with the sort on the right above a thin line, then three
 * cards a row, each with a small label above it, and the pages centred
 * at the bottom. The header is laid out like the Garage page: title, a short
 * line, and the search box under it (6 Dec 2026).
 * Our own cards, chips and colours. Only verified sellers.
 * Search, category, sort and page live in the URL, so Back and shared links work.
 *
 * /manufacturers (developer request, 6 Dec 2026) is the same page for
 * manufacturer accounts; /sellers then lists parts sellers only.
 */
const PAGES = {
  seller: {
    path: "/sellers",
    title: "Sellers",
    text: "Every seller is checked by Muhrak before they can sell. Find one by name or brand.",
    search: "Search sellers or brands",
    searchLabel: "Search sellers",
    loading: "Loading sellers",
    error: "Could not load sellers. Please try again.",
    noMatch: "No seller matches that",
    none: "No sellers here yet",
    noneText: "Verified sellers will appear here.",
    showAll: "Show all sellers",
    sample: "Sample Seller",
  },
  manufacturer: {
    path: "/manufacturers",
    title: "Manufacturers",
    text: "Every manufacturer is checked by Muhrak. Browse their catalogues and message them about bulk orders or a meeting.",
    search: "Search manufacturers or brands",
    searchLabel: "Search manufacturers",
    loading: "Loading manufacturers",
    error: "Could not load manufacturers. Please try again.",
    noMatch: "No manufacturer matches that",
    none: "No manufacturers here yet",
    noneText: "Verified manufacturers will appear here.",
    showAll: "Show all manufacturers",
    sample: "Sample Manufacturer",
  },
} as const;

export function SellersDirectory({ kind = "seller" }: { kind?: "seller" | "manufacturer" }) {
  const copy = PAGES[kind];
  const router = useRouter();
  const params = useSearchParams();
  const q = params.get("q")?.slice(0, 60) ?? "";
  const category = params.get("category") ?? "";
  const sort = params.get("sort") === "newest" ? "newest" : "name";
  const page = Math.max(1, Math.min(1000, Number(params.get("page")) || 1));

  const directory = useSellerDirectory({ q: q || undefined, category: category || undefined, kind, sort, page });
  const data = directory.data;
  // Sample cards fill the grid while there is only one real seller (developer request, 6 Dec 2026): the first page of "All" only.
  const showSamples = !q && !category && page === 1;

  function go(next: { q?: string; category?: string; sort?: string; page?: number }) {
    const merged = { q, category, sort, page: 1, ...next };
    const search = new URLSearchParams();
    if (merged.q) search.set("q", merged.q);
    if (merged.category) search.set("category", merged.category);
    if (merged.sort !== "name") search.set("sort", merged.sort);
    if (merged.page > 1) search.set("page", String(merged.page));
    router.push(search.size ? `${copy.path}?${search}` : copy.path, { scroll: false });
  }

  return (
    <main className="flex flex-1 flex-col bg-white text-ink">
      <SoftHero>
        <SiteNav side="buyer" current={copy.title} />
        {/* Laid out like the Garage page (developer request, 6 Dec 2026): title, a short line, then the search where Garage has its button. */}
        <div className="mx-auto flex w-full max-w-[760px] flex-col items-center px-4 pt-14 pb-16 text-center font-ai lg:pt-24 lg:pb-24">
          <h1 className="text-[30px] leading-[1.15] font-medium tracking-[-0.03em] text-ink sm:text-[36px]">{copy.title}</h1>
          <p className="mt-3 max-w-[520px] text-base leading-normal text-ink-tertiary">{copy.text}</p>
          <div className="mt-8 w-full">
            <SearchPill
              key={q}
              id="seller-search"
              label={copy.searchLabel}
              placeholder={copy.search}
              initial={q}
              maxLength={60}
              onSearch={(text) => go({ q: text })}
            />
          </div>

        </div>
      </SoftHero>

      <section aria-label={copy.title} className="mx-auto flex w-full max-w-[1200px] flex-col px-4 pt-2 pb-24 font-ai sm:px-8 lg:pb-[120px]">
        <div className="flex items-center gap-3 border-b border-black/8 pb-4">
          <nav aria-label="Categories" className="-mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1 py-1">
            <Chip active={!category} count={data?.allCount} onClick={() => go({ category: "" })}>
              All
            </Chip>
            {(data?.categories ?? []).map((item) => (
              <Chip key={item.id} active={category === item.id} count={item.count} onClick={() => go({ category: item.id })}>
                {item.name}
              </Chip>
            ))}
          </nav>
          <button
            type="button"
            onClick={() => go({ sort: sort === "name" ? "newest" : "name" })}
            aria-label={sort === "name" ? "Sorted A to Z. Show newest first" : "Newest first. Sort A to Z"}
            className={cn(
              "inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-black/[0.055] px-4 text-base leading-none font-medium text-ink-secondary hover:bg-black/[0.09]",
              softFocus,
            )}
          >
            <ArrowUpDown aria-hidden className="size-4" strokeWidth={1.8} />
            <span className="hidden sm:inline">{sort === "name" ? "A to Z" : "Newest"}</span>
          </button>
        </div>
        {q ? (
          <p className="mt-5 text-base text-ink-tertiary">
            Results for “<span className="text-ink">{q}</span>”.{" "}
            <button type="button" onClick={() => go({ q: "" })} className={cn("rounded-sm text-ink underline underline-offset-2", softFocus)}>
              Clear
            </button>
          </p>
        ) : null}

        <div className="mt-8">
          {directory.isPending ? (
            <Spinner label={copy.loading} className="py-20" />
          ) : directory.isError ? (
            <p role="alert" className="py-20 text-center text-sm text-destructive">
              {copy.error}
            </p>
          ) : data && (data.items.length > 0 || showSamples) ? (
            <>
              <ul className="grid grid-cols-1 gap-x-5 gap-y-9 min-[560px]:grid-cols-2 lg:grid-cols-3">
                {data.items.map((seller) => (
                  <li key={seller.id} className="flex flex-col gap-2.5">
                    <CardLabel>{seller.isNew ? "New on Muhrak" : null}</CardLabel>
                    <SellerCardView seller={seller} />
                  </li>
                ))}
                {/* Manufacturers: one clickable sample manufacturer with products (UI only, 7 Dec 2026). */}
                {showSamples && kind === "manufacturer" ? (
                  <li className="flex flex-col gap-2.5">
                    <CardLabel>Sample</CardLabel>
                    <SellerCardView seller={SAMPLE_CARD} />
                  </li>
                ) : null}
                {showSamples && kind === "seller"
                  ? SAMPLE_SELLERS.map((sample) => (
                      <li key={sample.name} className="flex flex-col gap-2.5">
                        <CardLabel>Sample</CardLabel>
                        <SampleCard sample={{ ...sample, name: sample.name.replace("Sample Seller", copy.sample) }} />
                      </li>
                    ))
                  : null}
              </ul>
              <div className="mt-14">
                <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(next) => go({ page: next })} />
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center gap-4 py-20 text-center">
              <p className="font-ai-serif text-[24px] leading-[1.2] text-[#8b8d96]">{q ? copy.noMatch : copy.none}</p>
              <p className="text-base text-ink-tertiary">{q ? `Nothing found for “${q}”. Try a brand or a part number.` : copy.noneText}</p>
              {q || category ? (
                <Chip onClick={() => router.push(copy.path)}>{copy.showAll}</Chip>
              ) : null}
            </div>
          )}
        </div>
      </section>

      <Footer side="buyer" soft />
    </main>
  );
}

/**
 * A seller (developer request, 6 Dec 2026, from a reference): the store cover
 * photo full width with the logo on a white tab at its bottom left; below,
 * the name with the verified mark, then place and product count (the
 * description shows only on the seller's own page, developer request 6 Dec).
 */
function SellerCardView({ seller }: { seller: SellerCard }) {
  return (
    <Link
      href={`/sellers/${seller.id}`}
      className={cn("group flex h-full flex-col overflow-hidden transition-shadow hover:shadow-[0_18px_44px_-22px_rgba(10,11,18,0.35),inset_0_0_0_1px_rgba(10,11,18,0.08)]", softCard, softFocus)}
    >
      <SellerCardFace
        name={seller.companyName}
        logoUrl={seller.logoUrl}
        coverUrl={seller.coverPhotoUrl}
        summary=""
        place={[seller.city, seller.countryName].filter(Boolean).join(", ")}
        productCount={seller.productCount}
      />
    </Link>
  );
}

/** The small capitals line above a card (the reference's "BEST SELLER"); kept even when empty so the rows line up. */
function CardLabel({ children }: { children: string | null }) {
  return <p className="h-4 text-[12px] leading-4 font-medium tracking-[0.06em] text-ink-secondary uppercase">{children}</p>;
}

/**
 * SAMPLE CARDS, UI ONLY (developer request, 6 Dec 2026): nine made-up
 * sellers so the grid can be judged while Muhrak has one real seller.
 * Not links, not in the API, marked "Sample" above each card.
 * Remove before this page goes to production (the main branch).
 */
const SAMPLE_SELLERS: readonly { name: string; place: string; productCount: number }[] = [
  { name: "Sample Seller 1", place: "Muscat, Oman", productCount: 42 },
  { name: "Sample Seller 2", place: "Muscat, Oman", productCount: 87 },
  { name: "Sample Seller 3", place: "Salalah, Oman", productCount: 31 },
  { name: "Sample Seller 4", place: "Nizwa, Oman", productCount: 120 },
  { name: "Sample Seller 5", place: "Sur, Oman", productCount: 56 },
  { name: "Sample Seller 6", place: "Ibri, Oman", productCount: 24 },
  { name: "Sample Seller 7", place: "Sohar, Oman", productCount: 68 },
  { name: "Sample Seller 8", place: "Barka, Oman", productCount: 39 },
  { name: "Sample Seller 9", place: "Duqm, Oman", productCount: 15 },
];

function SampleCard({ sample }: { sample: (typeof SAMPLE_SELLERS)[number] }) {
  return (
    <div aria-label={`${sample.name} (sample card)`} className={cn("flex h-full flex-col overflow-hidden", softCard)}>
      <SellerCardFace name={sample.name} logoUrl={null} coverUrl={null} summary="" place={sample.place} productCount={sample.productCount} verified={false} />
    </div>
  );
}
