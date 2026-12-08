"use client";

import { Globe, Mail, MapPin, Phone, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Distributor, SellerModel } from "@/schemas";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { useSellerModels } from "./api";
import { Pagination } from "./parts";
import { softCard, softFocus } from "./soft";

/**
 * The store's Distributor list and Model list tabs (8 Dec 2026). Both are
 * real data only: distributors the seller entered on their company profile,
 * and the codes of the store's live products. A tab is hidden when it has
 * nothing to show.
 */

const COUNTRY_NAMES = new Intl.DisplayNames(["en"], { type: "region" });
const countryName = (code: string) => COUNTRY_NAMES.of(code) ?? code;

/** Distributors, by country then name: who else sells this company's parts, with their contacts. */
export function DistributorList({ distributors }: { distributors: Distributor[] }) {
  const sorted = [...distributors].sort((a, b) => countryName(a.country).localeCompare(countryName(b.country)) || a.name.localeCompare(b.name));
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {sorted.map((item) => (
        <li key={`${item.name}|${item.country}`} className={cn("flex flex-col gap-3 p-5 sm:p-6", softCard)}>
          <div className="flex flex-col gap-1">
            <h3 className="text-[17px] leading-snug font-medium break-words text-ink">{item.name}</h3>
            <p className="flex items-center gap-1.5 text-[14px] text-ink-tertiary">
              <MapPin aria-hidden className="size-3.5 shrink-0" />
              {[item.city, countryName(item.country)].filter(Boolean).join(", ")}
            </p>
          </div>
          {item.phone || item.email || item.website ? (
            <div className="flex flex-col gap-1.5 text-[14px]">
              {item.phone ? (
                <a href={`tel:${item.phone}`} className={cn("flex items-center gap-2 self-start rounded-sm text-ink-secondary hover:text-ink hover:underline", softFocus)}>
                  <Phone aria-hidden className="size-3.5 shrink-0 text-ink-tertiary" />
                  {item.phone}
                </a>
              ) : null}
              {item.email ? (
                <a href={`mailto:${item.email}`} className={cn("flex min-w-0 items-center gap-2 self-start rounded-sm text-ink-secondary hover:text-ink hover:underline", softFocus)}>
                  <Mail aria-hidden className="size-3.5 shrink-0 text-ink-tertiary" />
                  <span className="truncate">{item.email}</span>
                </a>
              ) : null}
              {item.website ? (
                // A seller-entered link (https only, checked by the API): no referrer, not endorsed.
                <a
                  href={item.website}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                  className={cn("flex min-w-0 items-center gap-2 self-start rounded-sm text-ink-secondary hover:text-ink hover:underline", softFocus)}
                >
                  <Globe aria-hidden className="size-3.5 shrink-0 text-ink-tertiary" />
                  <span className="truncate">{item.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
                </a>
              ) : null}
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * Every live product by its code (main part number, or name), grouped by
 * category; a code opens its product. A search finds a code with or without
 * dashes, or a word of the name.
 */
export function ModelList({ sellerId }: { sellerId: string }) {
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQ(draft.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [draft]);
  const models = useSellerModels(sellerId, { q, page });
  const data = models.data;
  const groups: { name: string; items: SellerModel[] }[] = [];
  for (const item of data?.items ?? []) {
    const last = groups.at(-1);
    if (last?.name === item.categoryName) last.items.push(item);
    else groups.push({ name: item.categoryName, items: [item] });
  }

  return (
    <section aria-label="Model list" className={cn("flex flex-col gap-5 p-5 sm:p-8", softCard)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-base text-ink">
          {q ? "Found" : "All"} <span className="text-ink-tertiary">({(data?.total ?? 0).toLocaleString("en-US")})</span>
        </p>
        <label className="relative sm:w-[340px]">
          <span className="sr-only">Search models</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-ink-tertiary" />
          <input
            type="search"
            value={draft}
            maxLength={60}
            placeholder="Search a part number or name"
            onChange={(event) => setDraft(event.target.value)}
            className={cn("h-11 w-full rounded-full border border-black/10 bg-white pr-4 pl-10 text-[15px] text-ink placeholder:text-ink-tertiary", softFocus)}
          />
        </label>
      </div>
      {models.isPending ? (
        <Spinner label="Loading models" className="py-12" />
      ) : models.isError ? (
        <p role="alert" className="py-12 text-center text-sm text-destructive">
          Could not load the models. Please try again.
        </p>
      ) : groups.length === 0 ? (
        <p className="py-12 text-center text-base text-ink-tertiary">{q ? "No model matches this search." : "No models listed yet."}</p>
      ) : (
        <div className={cn("flex flex-col gap-5 transition-opacity", models.isPlaceholderData && "opacity-60")}>
          {groups.map((group, index) => (
            <div key={`${group.name}-${index}`} className="flex flex-col gap-3">
              <h3 className="rounded-[10px] bg-[#f5f6f8] px-4 py-2.5 text-[15px] font-medium text-ink">{group.name}</h3>
              <ul className="flex flex-wrap gap-x-7 gap-y-2.5 px-4">
                {group.items.map((item) => (
                  <li key={item.productId}>
                    <Link
                      href={`/sellers/${sellerId}/products/${item.productId}`}
                      title={item.code === item.name ? undefined : item.name}
                      className={cn("rounded-sm text-[15px] break-all text-ink-secondary hover:text-[#1f5fbf] hover:underline", softFocus)}
                    >
                      {item.code}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
        </div>
      )}
    </section>
  );
}
