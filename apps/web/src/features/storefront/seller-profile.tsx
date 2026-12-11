"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Copy, ExternalLink, MapPin, MessageCircle } from "lucide-react";
import { useState, type ReactNode } from "react";
import { type PublicProductCard, type PublicSeller } from "@/schemas";
import { Footer, SiteNav } from "@/components/landing/sections";
import { PageLoader } from "@/components/ui/logo-loader";
import { Spinner } from "@/components/ui/spinner";
import { availability } from "@/features/rfq/quote-request-dialog";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { usePublicSeller, useSellerProducts } from "./api";
import { Pagination } from "./parts";
import { Chip, ChipRow, LogoTile, softCard, softFocus, SoftHero, VerifiedMark } from "./soft";
import { ContactButtons } from "./contact-buttons";
import { HowToOrderDialog } from "./how-to-order";
import { StaticMap } from "./static-map";
import { PartTypeBadge, priceWithUnit } from "./part-type";
import { hasProductFilters, ProductFilterBar, readProductFilters, writeProductFilters, type ProductFilterValues } from "./product-filters";
import { useStoreDocuments } from "@/features/documents/api";
import { DataRoom } from "@/features/documents/public-documents";
import { DistributorList, ModelList } from "./store-lists";

/**
 * /sellers/[id]: a verified seller's page in the Muhrak AI style (developer
 * request, 18 Nov 2026): the landing nav, an identity card on the soft glow
 * (logo, serif name, verified mark, place, about, key facts), then Products
 * and About as chips. Product cards are kept simple (developer request,
 * 29 Nov 2026): photo, name, part number, price; the card opens the
 * product's page, where "Request quote" is. Only the facts Muhrak really has
 * (no "Established" or "Replies within").
 */

const dateFormat = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });

/**
 * Store page sections (developer request, 8 Dec 2026), the same for parts
 * sellers and manufacturers. Model list and Distributor list are UI only for
 * now: each shows an empty state until its data exists. The Data Room holds
 * the store's documents (8 Dec 2026) and is hidden while there are none.
 * "overview" is the Overview tab (named About until 8 Dec 2026).
 */
const TABS = [
  { id: "overview", label: "Overview" },
  { id: "products", label: "Product list" },
  { id: "data-room", label: "Data Room" },
  { id: "distributors", label: "Distributor list" },
  { id: "models", label: "Model list" },
] as const;
type TabId = (typeof TABS)[number]["id"];

function parseTab(value: string | null): TabId {
  // Overview is the first tab and where a store page opens (developer request, 8 Dec 2026).
  return TABS.find((item) => item.id === value)?.id ?? "overview";
}

export function SellerProfile({ id }: { id: string }) {
  const seller = usePublicSeller(id);

  if (seller.isPending) {
    return (
      <Shell>
        <PageLoader className="min-h-[60dvh]" />
      </Shell>
    );
  }
  if (seller.isError) {
    const missing = seller.error instanceof ApiError && seller.error.status === 404;
    return (
      <Shell>
        <div className="flex flex-col items-center gap-4 px-4 py-32 text-center font-ai">
          <p className="font-ai-serif text-[24px] leading-[1.2] text-[#8b8d96]">{missing ? "Seller not found" : "Something went wrong"}</p>
          <p className="text-base text-ink-tertiary">{missing ? "This seller is not on Muhrak, or is not verified yet." : "Could not load this seller. Please try again."}</p>
          <Link href="/sellers" className={cn("rounded-full bg-black/[0.055] px-4 py-2.5 text-base text-ink-secondary hover:bg-black/[0.09]", softFocus)}>
            See all sellers
          </Link>
        </div>
      </Shell>
    );
  }
  return <Profile seller={seller.data} />;
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col bg-white text-ink">
      <SoftHero>
        <SiteNav side="buyer" current="Sellers" />
        <div className="h-24" />
      </SoftHero>
      {children}
      <Footer side="buyer" soft />
    </main>
  );
}

function Profile({ seller }: { seller: PublicSeller }) {
  const router = useRouter();
  const params = useSearchParams();
  // "Chat" opens the Product list with a hint: a chat starts from a product's inquiry (11 Dec 2026).
  const [chatHint, setChatHint] = useState(false);
  const [howToOrder, setHowToOrder] = useState(false);
  const documentsQuery = useStoreDocuments(seller.id, null);
  const documents = documentsQuery.data?.items ?? [];
  const requested = parseTab(params.get("tab"));
  // A tab with nothing to show is hidden (no documents, no distributors, no live products), and an
  // old link to it opens the Overview.
  const empty = (id: TabId) =>
    (id === "data-room" && documentsQuery.isSuccess && documents.length === 0) ||
    (id === "distributors" && seller.distributors.length === 0) ||
    (id === "models" && seller.productCount === 0);
  const tab = empty(requested) ? "overview" : requested;
  const tabs = TABS.filter((item) => (item.id === "data-room" ? documents.length > 0 : !empty(item.id)));
  const category = params.get("category") ?? "";
  const page = Math.max(1, Math.min(1000, Number(params.get("page")) || 1));
  const filters = readProductFilters(params);

  // Filters stay while paging or changing the category; another tab leaves them behind.
  function href(next: { tab?: TabId; category?: string; page?: number; filters?: ProductFilterValues }) {
    const merged = { tab, category, page: 1, filters: next.tab && next.tab !== "products" ? {} : filters, ...next };
    const search = new URLSearchParams();
    if (merged.tab !== "overview") search.set("tab", merged.tab);
    if (merged.category) search.set("category", merged.category);
    if (merged.page > 1) search.set("page", String(merged.page));
    if (merged.tab === "products") writeProductFilters(search, merged.filters);
    return search.size ? `/sellers/${seller.id}?${search}` : `/sellers/${seller.id}`;
  }

  function go(next: { tab?: TabId; category?: string; page?: number; filters?: ProductFilterValues }) {
    router.push(href(next), { scroll: false });
  }

  const place = [seller.city, seller.countryName].filter(Boolean).join(", ");

  function openProducts() {
    go({ tab: "products" });
    document.getElementById("store-sections")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <main className="flex flex-1 flex-col bg-white text-ink">
      <SoftHero>
        {/* A manufacturer's store sits under Manufacturers (6 Dec 2026). */}
        <SiteNav side="buyer" current={seller.isManufacturer ? "Manufacturers" : "Sellers"} />
        <div className="mx-auto w-full max-w-[1100px] px-4 pt-6 pb-14 font-ai sm:px-8 lg:pt-12 lg:pb-20">
          <Link href={seller.isManufacturer ? "/manufacturers" : "/sellers"} className={cn("inline-flex items-center gap-1.5 rounded-sm text-sm text-ink-tertiary hover:text-ink", softFocus)}>
            <span aria-hidden>←</span> {seller.isManufacturer ? "All manufacturers" : "All sellers"}
          </Link>
          {/* Identity card. */}
          <section aria-label={seller.companyName} className={cn("mt-5 flex flex-col gap-7 p-6 sm:p-9", softCard)}>
            <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
              <LogoTile name={seller.companyName} logoUrl={seller.logoUrl} className="size-[104px] rounded-[26px] shadow-sm sm:size-[120px]" initialsClass="text-[40px]" />
              <div className="flex min-w-0 flex-col gap-2">
                <h1 className="font-ai-serif text-[30px] leading-[1.2] tracking-[-0.01em] break-words text-ink sm:text-[36px]">
                  {seller.companyName}
                  {/* Inline, so it stays next to the last word when the name wraps. Not for a company Muhrak
                      lists itself (11 Dec 2026): it was never verified. */}
                  {seller.isManaged ? null : <VerifiedMark className="ml-2 inline size-6 align-[-0.08em] sm:size-7" />}
                </h1>
                <p className="text-base text-ink-tertiary">
                  {seller.isManufacturer ? <span className="text-ink-secondary">Manufacturer · </span> : null}
                  {place || "Location not available"}
                  {seller.verifiedSince ? <span> · Verified by Muhrak</span> : seller.isManaged ? <span> · Listed by Muhrak</span> : null}
                </p>
                {/* The manufacturer's "For bulk orders… send an inquiry" line moved into How to order (11 Dec 2026). */}
              </div>
            </div>
            {/* Contact row (11 Dec 2026) in place of the key-fact boxes, which the Overview already
                lists (developer request). Manufacturer: Website, Phone, Chat, How to order. Parts
                seller: Website, Chat, How to order (its phone stays private). A chat starts from a product. */}
            <ContactButtons
              website={seller.website}
              phone={seller.phone}
              canChat={seller.canChat && seller.productCount > 0}
              onChat={() => {
                setChatHint(true);
                openProducts();
              }}
              onHowToOrder={() => setHowToOrder(true)}
              hidePhone={!seller.isManufacturer}
              className={seller.isManufacturer ? "max-w-[960px]" : "max-w-[720px]"}
            />
          </section>
        </div>
      </SoftHero>

      <section id="store-sections" className="mx-auto w-full max-w-[1100px] scroll-mt-4 px-4 pt-8 pb-24 font-ai sm:px-8 lg:pb-[120px]">
        <nav aria-label="Seller sections">
          <ChipRow>
            {tabs.map((item) => (
              <Chip
                key={item.id}
                active={tab === item.id}
                count={item.id === "products" ? seller.productCount : undefined}
                onClick={() => go({ tab: item.id })}
              >
                {item.label}
              </Chip>
            ))}
          </ChipRow>
        </nav>
        <div className="mt-8">
          {tab === "overview" ? (
            <Overview seller={seller} onCategory={(id) => go({ tab: "products", category: id })} />
          ) : tab === "data-room" ? (
            documentsQuery.isPending ? (
              <Spinner className="py-16" />
            ) : documentsQuery.isError ? (
              <p className="py-12 text-center text-base text-ink-tertiary">Could not load the documents. Please try again.</p>
            ) : (
              <DataRoom sellerId={seller.id} documents={documents} />
            )
          ) : tab === "distributors" ? (
            <DistributorList distributors={seller.distributors} />
          ) : tab === "models" ? (
            <ModelList sellerId={seller.id} />
          ) : (
            <Products
              seller={seller}
              chatHint={chatHint}
              category={category}
              page={page}
              filters={filters}
              onFilters={(next) => go({ tab: "products", category, filters: next })}
              onCategory={(id) => go({ tab: "products", category: id })}
              onPage={(next) => go({ tab: "products", category, page: next })}
            />
          )}
        </div>
      </section>

      <Footer side="buyer" soft />
      {howToOrder ? (
        <HowToOrderDialog
          seller={seller}
          onClose={() => setHowToOrder(false)}
          onProducts={() => {
            // A manufacturer's "Send an inquiry": the Product list with the chat hint.
            if (seller.isManufacturer) setChatHint(true);
            openProducts();
          }}
        />
      ) : null}
    </main>
  );
}

function Products({
  seller,
  chatHint,
  category,
  page,
  filters,
  onFilters,
  onCategory,
  onPage,
}: {
  seller: PublicSeller;
  chatHint: boolean;
  category: string;
  page: number;
  filters: ProductFilterValues;
  onFilters: (next: ProductFilterValues) => void;
  onCategory: (id: string) => void;
  onPage: (page: number) => void;
}) {
  const products = useSellerProducts(seller.id, { category: category || undefined, page, filters });
  const data = products.data;
  // Categories and the Filters button share one row (developer request, 10 Dec 2026).
  const categories =
    seller.categories.length > 1 ? (
      <ChipRow label="Categories">
        <Chip size="sm" active={!category} count={seller.productCount} onClick={() => onCategory("")}>
          All
        </Chip>
        {seller.categories.map((item) => (
          <Chip key={item.id} size="sm" active={category === item.id} count={item.count} onClick={() => onCategory(item.id)}>
            {item.name}
          </Chip>
        ))}
      </ChipRow>
    ) : null;
  return (
    <div className="flex flex-col gap-6">
      {chatHint ? (
        <p role="status" className="flex items-start gap-2.5 rounded-[16px] bg-[#2c6db3]/[0.07] px-4 py-3 text-[14px] leading-relaxed text-ink-secondary">
          <MessageCircle aria-hidden className="mt-0.5 size-4 shrink-0 text-[#2c6db3]" strokeWidth={2} />
          <span>
            To chat with {seller.companyName}, open a product and press{" "}
            <span className="font-medium text-ink">{seller.isManufacturer ? "Send inquiry" : "Request quote"}</span>. The chat opens in your messenger.
          </span>
        </p>
      ) : null}
      {seller.productCount > 1 || hasProductFilters(filters) ? (
        <ProductFilterBar value={filters} onChange={onFilters} leading={categories} />
      ) : (
        categories
      )}
      {products.isPending ? (
        <Spinner label="Loading products" className="py-20" />
      ) : products.isError ? (
        <p role="alert" className="py-20 text-center text-sm text-destructive">
          Could not load products. Please try again.
        </p>
      ) : data && data.items.length > 0 ? (
        <>
          <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {data.items.map((product) => (
              <li key={product.id}>
                <ProductCardView sellerId={seller.id} product={product} />
              </li>
            ))}
          </ul>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={onPage} />
        </>
      ) : (
        <p className="py-16 text-center text-base text-ink-tertiary">
          {hasProductFilters(filters) ? "No products match these filters." : "This seller has no live products here yet."}
        </p>
      )}
    </div>
  );
}

/** A product, kept simple: its photo, name, part number and price. The whole card opens the product's page. */
export function ProductCardView({ sellerId, product }: { sellerId: string; product: PublicProductCard }) {
  return (
    <Link href={`/sellers/${sellerId}/products/${product.id}`} className={cn("group flex h-full flex-col gap-3 rounded-[14px]", softFocus)}>
      {/* Photo alone in a plain white frame; the details sit below it, outside the frame. */}
      <div className="relative aspect-[5/4] overflow-hidden rounded-[14px] border border-black/[0.08] bg-white transition-colors group-hover:border-black/20">
        {product.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- public product photo from storage, sized by CSS
          <img src={product.photoUrl} alt="" loading="lazy" className="absolute inset-[10%] size-[80%] object-contain" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-[13px] text-ink-placeholder">No photo yet</span>
        )}
      </div>
      <div className="flex flex-col gap-1 px-0.5">
        <PartTypeBadge partSource={product.partSource} className="mb-0.5 self-start" />
        <h3 className="line-clamp-2 text-base leading-snug font-medium text-ink group-hover:underline">{product.name}</h3>
        {product.partNumber ? <p className="line-clamp-2 text-[14px] leading-snug text-ink-tertiary">{product.partNumber}</p> : null}
        <p className="text-[14px] text-ink-secondary">
          {priceWithUnit(product)}
          <span className="text-ink-tertiary"> · {availability(product)}</span>
        </p>
      </div>
    </Link>
  );
}

/**
 * Overview (developer request, 8 Dec 2026): the company overview card, the
 * Location card under it, and the key facts on the right.
 */
function Overview({ seller, onCategory }: { seller: PublicSeller; onCategory: (id: string) => void }) {
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <div className="flex min-w-0 flex-col gap-5">
        <div className={cn("flex flex-col gap-8 p-6 sm:p-8", softCard)}>
          <div className="flex flex-col gap-3">
            <h2 className="font-ai-serif text-[24px] leading-tight text-ink">Company overview</h2>
            <p className="max-w-[680px] text-base leading-relaxed whitespace-pre-line text-ink-secondary">{seller.about || (seller.isManaged ? "Not available." : "This seller has not written an introduction yet.")}</p>
          </div>
          {seller.brands.length > 0 ? (
            <div className="flex flex-col gap-3">
              <h3 className="text-sm font-medium text-ink">Brands they carry</h3>
              <ul className="flex flex-wrap gap-2">
                {seller.brands.map((brand) => (
                  <li key={brand} className="rounded-full bg-black/[0.055] px-3.5 py-2 text-[14px] text-ink-secondary">
                    {brand}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {seller.categories.length > 0 ? (
            <div className="flex flex-col gap-3">
              <h3 className="text-sm font-medium text-ink">What they sell</h3>
              <div className="flex flex-wrap gap-2">
                {seller.categories.map((item) => (
                  <Chip key={item.id} count={item.count} onClick={() => onCategory(item.id)}>
                    {item.name}
                  </Chip>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        <LocationCard seller={seller} />
      </div>
      <dl className={cn("flex h-fit flex-col divide-y divide-black/8 px-6", softCard)}>
        {[
          ...(seller.isManufacturer ? [{ label: "Type", value: "Manufacturer" }] : []),
          { label: "Location", value: [seller.city, seller.countryName].filter(Boolean).join(", ") || "Not available" },
          // A Muhrak-managed manufacturer (11 Dec 2026) was listed by Muhrak, not verified.
          seller.isManaged
            ? { label: "Listed by", value: "Muhrak" }
            : { label: "Verified by Muhrak", value: seller.verifiedSince ? `Since ${dateFormat.format(new Date(seller.verifiedSince))}` : "Yes" },
          { label: "On Muhrak since", value: dateFormat.format(new Date(seller.memberSince)) },
          { label: "Live products", value: seller.productCount.toLocaleString("en-US") },
        ].map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-4 py-4 text-sm">
            <dt className="text-ink-tertiary">{row.label}</dt>
            <dd className="text-right text-ink">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * The company's location (8 Dec 2026, optional): the map of the pin read from
 * the seller's Google Maps link (OpenStreetMap images, no cookies), the
 * written address, Copy address and Open in Google Maps (the seller's own
 * link when there is one). No Google frame: it would load Google, with its
 * cookies, on every visit.
 */
function LocationCard({ seller }: { seller: PublicSeller }) {
  const [copied, setCopied] = useState(false);
  const place = [seller.city, seller.countryName].filter(Boolean).join(", ");
  const address = seller.address;
  const full = address ? (address.toLowerCase().includes(seller.city.toLowerCase()) ? address : `${address}, ${place}`) : null;
  const googleMapsHref = seller.mapUrl ?? (full ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(full)}` : null);

  async function copy() {
    if (!full) return;
    try {
      await navigator.clipboard.writeText(full);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked (permissions): the address stays on screen to copy by hand.
    }
  }

  return (
    <section aria-labelledby="store-location" className={cn("flex flex-col gap-4 p-6 sm:p-8", softCard)}>
      <h2 id="store-location" className="font-ai-serif text-[24px] leading-tight text-ink">
        Location
      </h2>
      {seller.mapPin ? <StaticMap pin={seller.mapPin} label={seller.companyName} /> : null}
      {full || googleMapsHref ? (
        <>
          <p className="flex items-start gap-2.5 text-base leading-relaxed text-ink-secondary">
            <MapPin aria-hidden className="mt-1 size-[18px] shrink-0 text-ink-tertiary" />
            <span className="min-w-0 break-words">{full ?? place}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {full ? (
              <button
                type="button"
                onClick={copy}
                className={cn("inline-flex h-10 items-center gap-2 rounded-full bg-black/[0.055] px-4 text-[14px] font-medium text-ink-secondary hover:bg-black/[0.09]", softFocus)}
              >
                {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
                {copied ? "Copied" : "Copy address"}
              </button>
            ) : null}
            {googleMapsHref ? (
              <a
                href={googleMapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className={cn("inline-flex h-10 items-center gap-2 rounded-full bg-ink px-4 text-[14px] font-medium text-white hover:opacity-90", softFocus)}
              >
                <ExternalLink aria-hidden className="size-4" />
                Open in Google Maps
              </a>
            ) : null}
          </div>
        </>
      ) : (
        <p className="flex items-start gap-2.5 text-base leading-relaxed text-ink-tertiary">
          <MapPin aria-hidden className="mt-1 size-[18px] shrink-0" />
          <span>
            {place || "Not available"}
            <span className="block text-[14px]">{seller.isManaged ? "No street address available." : "No street address added yet."}</span>
          </span>
        </p>
      )}
    </section>
  );
}
