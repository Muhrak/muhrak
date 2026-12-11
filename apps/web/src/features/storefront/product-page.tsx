"use client";

import Link from "next/link";
import { ProductDocuments } from "@/features/documents/public-documents";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { CONDITION_LABELS, productSpecRows, type PublicProductResponse } from "@/schemas";
import { Footer, SiteNav } from "@/components/landing/sections";
import { PageLoader } from "@/components/ui/logo-loader";
import { LOGIN_PATH } from "@/features/auth/paths";
import { useSession } from "@/features/auth/session";
import { availability, QuoteRequestDialog, type QuoteTarget } from "@/features/rfq/quote-request-dialog";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { usePublicSellerProduct, useSellerProducts } from "./api";
import { ActionArrow, DetailGallery, DetailHeading, DetailPage, DetailText, detailActionClass } from "./detail";
import { PartTypeBadge, priceWithUnit } from "./part-type";
import { ProductCardView } from "./seller-profile";
import { LogoTile, softFocus, SoftHero, VerifiedMark } from "./soft";

/**
 * /sellers/[id]/products/[productId]: one live product of a verified seller
 * (developer request, 29 Nov 2026), on the shared detail layout (1 Dec
 * 2026, `./detail`): photos on the left; name, price, one action ("Request
 * quote"), description, part details and the seller on the right; more of
 * the seller's products below. "Request quote" needs a buyer sign-in;
 * visitors go to the buyer login and come back with the form open (?quote=1).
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
    <Shell current={query.data.seller.isManufacturer ? "Manufacturers" : "Sellers"}>
      <Product data={query.data} />
    </Shell>
  );
}

function Shell({ children, current = "Sellers" }: { children: ReactNode; current?: string }) {
  return (
    <main className="flex flex-1 flex-col bg-white text-ink">
      <SoftHero>
        <SiteNav side="buyer" current={current} />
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
    minOrderQuantity: product.minOrderQuantity,
    seller: { id: seller.id, companyName: seller.companyName, city: seller.city, countryName: seller.countryName, isManufacturer: seller.isManufacturer },
  };

  const place = [seller.city, seller.countryName].filter(Boolean).join(", ");

  return (
    <DetailPage
      back={{ href: `/sellers/${seller.id}`, label: seller.companyName }}
      gallery={<DetailGallery name={product.name} urls={product.photoUrls} fit="product" />}
      below={<MoreFromSeller sellerId={seller.id} sellerName={seller.companyName} currentId={product.id} />}
    >
      <div className="flex flex-col gap-7">
        <DetailHeading
          eyebrow={
            <>
              {product.categoryName ? <span>{product.categoryName}</span> : null}
              <PartTypeBadge partSource={product.partSource} />
            </>
          }
          title={product.name}
          meta={[product.brand, CONDITION_LABELS[product.condition]].filter(Boolean).join(" · ")}
          keyLine={
            <>
              {priceWithUnit(product)}
              <span className="ml-2 align-middle text-[14px] tracking-normal text-ink-tertiary">{availability(product)}</span>
              {product.minOrderQuantity > 1 ? (
                <span className="mt-1.5 block text-[14px] tracking-normal text-ink-tertiary">Minimum order: {product.minOrderQuantity}</span>
              ) : null}
            </>
          }
        />
        {seller.isManaged ? (
          // Listed by Muhrak (11 Dec 2026): no account to answer an inquiry; their store page has the contacts.
          <>
            <Link href={`/sellers/${seller.id}`} className={detailActionClass}>
              Contact the manufacturer
              <ActionArrow />
            </Link>
            <p className="-mt-3 text-[14px] leading-[1.5] text-ink-tertiary">Listed by Muhrak. Their store page has their website and how to order.</p>
          </>
        ) : (
          <>
            <button type="button" onClick={requestQuote} className={detailActionClass}>
              {seller.isManufacturer ? "Send inquiry" : "Request quote"}
              <ActionArrow />
            </button>
            {seller.isManufacturer ? (
              <p className="-mt-3 text-[14px] leading-[1.5] text-ink-tertiary">From the manufacturer. Message them about bulk orders, prices or a meeting.</p>
            ) : null}
          </>
        )}
      </div>

      {product.description ? <DetailText>{product.description}</DetailText> : null}

      <Specifications product={product} />

      <ProductDocuments sellerId={seller.id} productId={product.id} />

      <section className="flex flex-col gap-3">
        <h2 className="text-[15px] font-medium text-ink">{seller.isManufacturer ? "Manufacturer" : "Sold by"}</h2>
        <Link href={`/sellers/${seller.id}`} className={cn("group flex items-center gap-3.5 self-start rounded-[16px]", softFocus)}>
          <LogoTile name={seller.companyName} logoUrl={seller.logoUrl} className="size-12 shrink-0 rounded-[14px] border border-black/[0.06]" initialsClass="text-[17px]" />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="flex items-center gap-1.5 text-[15px] font-medium text-ink group-hover:underline">
              <span className="truncate">{seller.companyName}</span>
              {seller.isManaged ? null : <VerifiedMark className="size-[17px] shrink-0" />}
            </span>
            <span className="truncate text-[13px] text-ink-tertiary">{place || (seller.isManaged ? "Listed by Muhrak" : "")}</span>
          </span>
        </Link>
      </section>

      {quoteOpen ? <QuoteRequestDialog key={product.id} result={target} onClose={() => router.replace(pagePath, { scroll: false })} /> : null}
    </DetailPage>
  );
}

/** Up to four more of the seller's live products (the reference's collection row), with a link to all of them. */
function MoreFromSeller({ sellerId, sellerName, currentId }: { sellerId: string; sellerName: string; currentId: string }) {
  const query = useSellerProducts(sellerId, { page: 1 });
  const others = (query.data?.items ?? []).filter((item) => item.id !== currentId).slice(0, 4);
  if (others.length === 0) return null;
  return (
    <section aria-labelledby="more-from-seller" className="mt-20 flex flex-col gap-6 border-t border-black/8 pt-10 lg:mt-28">
      <div className="flex items-end justify-between gap-4">
        <h2 id="more-from-seller" className="text-[22px] leading-tight tracking-[-0.02em] text-ink sm:text-[26px]">
          More from {sellerName}
        </h2>
        <Link href={`/sellers/${sellerId}`} className={cn("shrink-0 rounded-sm text-sm text-ink-tertiary hover:text-ink", softFocus)}>
          See all
        </Link>
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4 lg:gap-x-6">
        {others.map((item) => (
          <li key={item.id}>
            <ProductCardView sellerId={sellerId} product={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The Specifications table (8 Dec 2026): rows left out when empty (never a
 * dash), a Copy button on the main part number. Never the SKU or any ID:
 * the public product has neither.
 */
function Specifications({ product }: { product: PublicProductResponse["product"] }) {
  const rows = productSpecRows(product);
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="product-specs" className="flex flex-col gap-3">
      <h2 id="product-specs" className="text-[15px] font-medium text-ink">
        Specifications
      </h2>
      <dl className="flex flex-col">
        {rows.map((row) => (
          <div key={row.key} className="grid grid-cols-[120px_minmax(0,1fr)] items-start gap-x-6 py-[7px] text-[14px] leading-[1.45] sm:grid-cols-[170px_minmax(0,1fr)]">
            <dt className="text-ink-tertiary">{row.label}</dt>
            <dd className="flex min-w-0 items-start gap-2 text-ink">
              <span className="min-w-0 break-words whitespace-pre-line">{row.value}</span>
              {row.key === "partNumber" ? <CopyText text={row.value} label="part number" /> : null}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function CopyText({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked (permissions): the number stays on screen to copy by hand.
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Copied" : `Copy ${label}`}
      title={copied ? "Copied" : `Copy ${label}`}
      className={cn("-my-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-ink-tertiary hover:bg-black/[0.055] hover:text-ink", softFocus)}
    >
      {copied ? <Check aria-hidden className="size-3.5" /> : <Copy aria-hidden className="size-3.5" />}
    </button>
  );
}
