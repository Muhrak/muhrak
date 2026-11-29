"use client";

import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { CONDITION_LABELS, formatMoney, PART_SOURCE_LABELS, UNIT_LABELS, type PublicProductResponse } from "@/schemas";
import { Footer, SiteNav } from "@/components/landing/sections";
import { PageLoader } from "@/components/ui/logo-loader";
import { LOGIN_PATH } from "@/features/auth/paths";
import { useSession } from "@/features/auth/session";
import { availability, QuoteRequestDialog, type QuoteTarget } from "@/features/rfq/quote-request-dialog";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { usePublicSellerProduct } from "./api";
import { LogoTile, softCard, softFocus, SoftHero, VerifiedMark } from "./soft";

/**
 * /sellers/[id]/products/[productId]: one live product of a verified seller
 * (developer request, 29 Nov 2026), in the Muhrak AI style: photos on the
 * left, the facts on the right, the seller, and one action only: "Request
 * quote" (buyer sign-in needed; visitors go to the buyer login and come back
 * with the form open, ?quote=1).
 */
export function ProductPage({ sellerId, productId }: { sellerId: string; productId: string }) {
  const query = usePublicSellerProduct(sellerId, productId);

  if (query.isPending) {
    return (
      <Shell>
        <PageLoader className="min-h-[60dvh]" />
      </Shell>
    );
  }
  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <Shell>
        <div className="flex flex-col items-center gap-4 px-4 py-32 text-center font-ai">
          <p className="font-ai-serif text-[24px] leading-[1.2] text-[#8b8d96]">{missing ? "Product not found" : "Something went wrong"}</p>
          <p className="text-base text-ink-tertiary">{missing ? "This product is not on sale on Muhrak any more." : "Could not load this product. Please try again."}</p>
          <Link href={`/sellers/${sellerId}`} className={cn("rounded-full bg-black/[0.055] px-4 py-2.5 text-base text-ink-secondary hover:bg-black/[0.09]", softFocus)}>
            See the seller&apos;s products
          </Link>
        </div>
      </Shell>
    );
  }
  return (
    <Shell>
      <Product data={query.data} />
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col bg-white text-ink">
      <SoftHero>
        <SiteNav side="buyer" current="Sellers" />
      </SoftHero>
      {children}
      <Footer side="buyer" soft />
    </main>
  );
}

function Product({ data }: { data: PublicProductResponse }) {
  const { product, seller } = data;
  const router = useRouter();
  const params = useSearchParams();
  const buyer = useSession("buyer");
  const pagePath = `/sellers/${seller.id}/products/${product.id}`;
  const quoteOpen = params.get("quote") === "1" && buyer?.user.role === "buyer";

  // A buyer sign-in is needed (a seller signed in counts as a visitor here); visitors come back with the form open.
  function requestQuote() {
    const withForm = `${pagePath}?quote=1`;
    if (buyer?.user.role === "buyer") router.replace(withForm, { scroll: false });
    else router.push(`${LOGIN_PATH.buyer}?next=${encodeURIComponent(withForm)}`);
  }

  const target: QuoteTarget = {
    productId: product.id,
    name: product.name,
    partNumber: product.partNumbers[0] ?? null,
    fitment: product.fitments[0] ?? null,
    photoUrl: product.photoUrls[0] ?? null,
    price: product.price,
    availability: product.availability,
    stockQuantity: product.stockQuantity,
    leadTimeDays: product.leadTimeDays,
    seller: { id: seller.id, companyName: seller.companyName, city: seller.city, countryName: seller.countryName },
  };

  const unit = product.unit === "piece" ? "" : ` / ${UNIT_LABELS[product.unit].one}`;
  const facts: [string, string][] = [
    ["Part number", product.partNumbers.join(", ")],
    ["Brand", product.brand ?? ""],
    ["Category", product.categoryName],
    ["Condition", CONDITION_LABELS[product.condition]],
    ["Part type", product.partSource ? PART_SOURCE_LABELS[product.partSource] : ""],
    ["Fits", product.fitments.join(", ")],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  const place = [seller.city, seller.countryName].filter(Boolean).join(", ");

  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 pt-2 pb-24 font-ai sm:px-8 lg:pb-[120px]">
      <Link href={`/sellers/${seller.id}`} className={cn("inline-flex items-center gap-1.5 rounded-sm text-sm text-ink-tertiary hover:text-ink", softFocus)}>
        <ArrowLeft aria-hidden className="size-4" />
        {seller.companyName}
      </Link>

      <div className="mt-5 grid gap-8 lg:grid-cols-2 lg:gap-12">
        <Gallery name={product.name} urls={product.photoUrls} />

        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <h1 className="font-ai-serif text-[26px] leading-[1.2] tracking-[-0.01em] break-words text-ink sm:text-[30px]">{product.name}</h1>
            <p className="text-lg text-ink">
              {product.price ? `${formatMoney(product.price)}${unit}` : "Price on request"}
              <span className="text-[15px] text-ink-tertiary"> · {availability(product)}</span>
            </p>
          </div>

          {facts.length > 0 ? (
            <dl className="flex flex-col divide-y divide-black/[0.06] rounded-[20px] bg-[#f5f8fc] px-5">
              {facts.map(([label, value]) => (
                <div key={label} className="flex gap-4 py-3.5">
                  <dt className="w-[110px] shrink-0 text-[15px] text-ink-tertiary">{label}</dt>
                  <dd className="min-w-0 text-[15px] break-words text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          {product.description ? <p className="text-base leading-relaxed whitespace-pre-line text-ink-secondary">{product.description}</p> : null}

          <Link href={`/sellers/${seller.id}`} className={cn("flex items-center gap-3.5 p-3.5", softCard, softFocus)}>
            <LogoTile name={seller.companyName} logoUrl={seller.logoUrl} className="size-14 shrink-0 rounded-[16px]" initialsClass="text-[20px]" />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex items-center gap-1.5 text-base font-medium text-ink">
                <span className="truncate">{seller.companyName}</span>
                <VerifiedMark className="size-[18px] shrink-0" />
              </span>
              <span className="truncate text-[13px] text-ink-tertiary">{place}</span>
            </span>
          </Link>

          <button type="button" onClick={requestQuote} className={cn("h-12 w-full rounded-full bg-ink text-base font-medium text-white hover:opacity-90", softFocus)}>
            Request quote
          </button>
        </div>
      </div>

      {quoteOpen ? <QuoteRequestDialog key={product.id} result={target} onClose={() => router.replace(pagePath, { scroll: false })} /> : null}
    </div>
  );
}

/** The product's photos: one large, arrows and small thumbnails when there are several. */
function Gallery({ name, urls }: { name: string; urls: string[] }) {
  const [index, setIndex] = useState(0);
  const count = urls.length;
  const current = urls[Math.min(index, count - 1)];
  const step = (delta: number) => setIndex((value) => (value + delta + count) % count);
  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-square overflow-hidden rounded-[24px] bg-linear-to-b from-white to-[#eef3f8] shadow-[inset_0_0_0_1px_rgba(10,11,18,0.06)]">
        {current ? (
          // eslint-disable-next-line @next/next/no-img-element -- public product photo from storage, sized by CSS
          <img src={current} alt={count > 1 ? `${name}, photo ${index + 1} of ${count}` : name} className="absolute inset-[6%] size-[88%] object-contain" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-sm text-ink-placeholder">No photo yet</span>
        )}
        {count > 1 ? (
          <>
            <button
              type="button"
              aria-label="Previous photo"
              onClick={() => step(-1)}
              className={cn("absolute top-1/2 left-3 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow-sm hover:bg-white", softFocus)}
            >
              <ChevronLeft aria-hidden className="size-5" />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              onClick={() => step(1)}
              className={cn("absolute top-1/2 right-3 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow-sm hover:bg-white", softFocus)}
            >
              <ChevronRight aria-hidden className="size-5" />
            </button>
          </>
        ) : null}
      </div>
      {count > 1 ? (
        <ul className="flex gap-2 overflow-x-auto">
          {urls.map((url, i) => (
            <li key={url}>
              <button
                type="button"
                aria-label={`Show photo ${i + 1}`}
                aria-current={i === index ? "true" : undefined}
                onClick={() => setIndex(i)}
                className={cn(
                  "relative block size-16 overflow-hidden rounded-[14px] bg-[#f5f8fc]",
                  i === index ? "ring-2 ring-ink" : "ring-1 ring-black/[0.06] hover:ring-black/20",
                  softFocus,
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- public product photo from storage */}
                <img src={url} alt="" className="absolute inset-[8%] size-[84%] object-contain" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
