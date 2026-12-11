import {
  GCC_COUNTRY_NAMES,
  MODEL_LIST_PAGE_SIZE,
  PART_SEARCH_PAGE_SIZE,
  STOREFRONT_PAGE_SIZE,
  type PartSearchQuery,
  type PartSearchResponse,
  type PublicProductResponse,
  type PublicSeller,
  type SellerDirectoryQuery,
  type SellerDirectoryResponse,
  type SellerModelsQuery,
  type SellerModelsResponse,
  type SellerProductsQuery,
  type SellerProductsResponse,
} from "../../schemas";
import { notFound } from "../../shared/errors";
import { getManagedSellerIds, getSellerKinds, listManufacturerIds } from "../auth";
import {
  countSellersPerCategory,
  getPublishedProduct,
  getSellerCatalogStats,
  listPublishedProducts,
  listSellerModels,
  searchLiveProducts,
  sellersMatchingProductText,
  sellersPublishingInCategory,
} from "../catalog";
import { getVerifiedSellerProfile, getVerifiedSellerProfiles, listVerifiedSellerIds, listVerifiedSellersPage } from "../seller";
import { getPublicCoverUrls, getPublicLogoUrls } from "../upload";

/**
 * Storefront: the public Sellers directory and seller profile pages (no
 * sign-in). It owns no tables; it combines the seller module (who is
 * verified, company details) with the catalog (live products).
 *
 * Only VERIFIED sellers appear, and only their PUBLISHED products. A seller
 * who is not (or no longer) verified is a 404, products included. Nothing
 * private is returned (no email, CR or VAT; a parts seller's phone stays
 * private, and the website shows on the store page only).
 */

const NEW_SELLER_DAYS = 30;
const NOT_FOUND = "Seller not found";
const PRODUCT_NOT_FOUND = "Product not found";

const SUMMARY_CHARS = 160;

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

/**
 * A country's English name: the GCC names we use everywhere, else the
 * standard name (Muhrak-managed manufacturers are often outside the GCC).
 * Empty when there is none ("Not available" on the page).
 */
export function countryName(code: string): string {
  if (!code) return "";
  const gcc = (GCC_COUNTRY_NAMES as Record<string, string>)[code];
  if (gcc) return gcc;
  try {
    return /^[A-Z]{2}$/.test(code) ? (regionNames.of(code) ?? "") : "";
  } catch {
    return "";
  }
}

/** The start of the "about" text on one line (the card shows two lines), cut at a word. */
export function cardSummary(about: string): string {
  const flat = about.replace(/\s+/g, " ").trim();
  if (flat.length <= SUMMARY_CHARS) return flat;
  const cut = flat.slice(0, SUMMARY_CHARS);
  const space = cut.lastIndexOf(" ");
  return `${(space > SUMMARY_CHARS / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export async function getDirectory(query: SellerDirectoryQuery, now = new Date()): Promise<SellerDirectoryResponse> {
  const [allVerifiedIds, manufacturerIds] = await Promise.all([listVerifiedSellerIds(), listManufacturerIds()]);
  // Parts sellers or manufacturers only (6 Dec 2026: the Sellers and Manufacturers pages):
  // every count, tab and match below is over that kind alone.
  const manufacturers = new Set(manufacturerIds);
  const verifiedIds = query.kind ? allVerifiedIds.filter((id) => manufacturers.has(id) === (query.kind === "manufacturer")) : allVerifiedIds;
  const text = query.q?.trim() || null;
  const [categories, inCategory, matchingProducts] = await Promise.all([
    countSellersPerCategory(verifiedIds),
    query.category ? sellersPublishingInCategory(query.category, verifiedIds) : Promise.resolve(null),
    text ? sellersMatchingProductText(text, verifiedIds) : Promise.resolve([]),
  ]);
  const candidates = inCategory ?? (query.kind ? verifiedIds : null);

  const page = await listVerifiedSellersPage({
    ids: candidates,
    q: text,
    alsoMatchingIds: matchingProducts,
    sort: query.sort,
    offset: (query.page - 1) * STOREFRONT_PAGE_SIZE,
    limit: STOREFRONT_PAGE_SIZE,
  });
  const ids = page.rows.map((row) => row.userId);
  const [stats, logos, covers, managed] = await Promise.all([
    getSellerCatalogStats(ids),
    getPublicLogoUrls(page.rows.flatMap((row) => (row.logoUploadId ? [row.logoUploadId] : []))),
    getPublicCoverUrls(page.rows.flatMap((row) => (row.coverUploadId ? [row.coverUploadId] : []))),
    getManagedSellerIds(ids),
  ]);

  return {
    items: page.rows.map((row) => {
      const stat = stats.get(row.userId);
      return {
        id: row.userId,
        companyName: row.companyName,
        city: row.city,
        countryName: countryName(row.country),
        logoUrl: row.logoUploadId ? (logos.get(row.logoUploadId) ?? null) : null,
        productCount: stat?.productCount ?? 0,
        mainCategory: stat?.mainCategory ?? null,
        // The seller's own cover only (6 Dec 2026): a product photo is not cut for the card.
        coverPhotoUrl: row.coverUploadId ? (covers.get(row.coverUploadId) ?? null) : null,
        summary: cardSummary(row.about),
        isNew: !managed.has(row.userId) && row.verifiedAt !== null && now.getTime() - row.verifiedAt.getTime() < NEW_SELLER_DAYS * 86_400_000,
        isManufacturer: manufacturers.has(row.userId),
        isManaged: managed.has(row.userId),
      };
    }),
    total: page.total,
    page: query.page,
    pageSize: STOREFRONT_PAGE_SIZE,
    allCount: verifiedIds.length,
    categories,
  };
}

export async function getSeller(sellerId: string): Promise<PublicSeller> {
  const profile = await getVerifiedSellerProfile(sellerId);
  if (!profile) throw notFound(NOT_FOUND);
  const [stats, logos, kinds, managedIds] = await Promise.all([
    getSellerCatalogStats([sellerId]),
    getPublicLogoUrls(profile.logoUploadId ? [profile.logoUploadId] : []),
    getSellerKinds([sellerId]),
    getManagedSellerIds([sellerId]),
  ]);
  const stat = stats.get(sellerId);
  const isManufacturer = kinds.get(sellerId) === "manufacturer";
  const isManaged = managedIds.has(sellerId);
  return {
    id: profile.userId,
    companyName: profile.companyName,
    about: profile.about,
    address: profile.address,
    mapUrl: profile.mapUrl,
    mapPin: profile.mapPin,
    city: profile.city,
    countryName: countryName(profile.country),
    brands: profile.brands,
    distributors: profile.distributors,
    logoUrl: profile.logoUploadId ? (logos.get(profile.logoUploadId) ?? null) : null,
    // Muhrak lists a managed manufacturer itself; it was never verified as a company (11 Dec 2026).
    verifiedSince: isManaged ? null : (profile.verifiedAt?.toISOString() ?? null),
    memberSince: profile.createdAt.toISOString(),
    productCount: stat?.productCount ?? 0,
    categories: stat?.categories ?? [],
    isManufacturer,
    isManaged,
    // The company website shows on every store page (developer request, 11 Dec 2026);
    // the phone for manufacturers only: a parts seller is reached through quote requests.
    website: profile.website,
    phone: isManufacturer ? profile.phone || null : null,
    // A Muhrak-managed manufacturer has no account to answer (11 Dec 2026).
    canChat: !isManaged,
  };
}

export async function getSellerProducts(sellerId: string, query: SellerProductsQuery): Promise<SellerProductsResponse> {
  // Not verified (or not a seller): no products either.
  if (!(await getVerifiedSellerProfile(sellerId))) throw notFound(NOT_FOUND);
  const result = await listPublishedProducts({
    sellerUserId: sellerId,
    categoryId: query.category ?? null,
    filters: { partSource: query.partSource, condition: query.condition, brand: query.brand, make: query.make, availability: query.availability },
    page: query.page,
    pageSize: STOREFRONT_PAGE_SIZE,
  });
  return { ...result, page: query.page, pageSize: STOREFRONT_PAGE_SIZE };
}

/** The store's Model list (8 Dec 2026): a verified store's live products by code, grouped by category. */
export async function getSellerModels(sellerId: string, query: SellerModelsQuery): Promise<SellerModelsResponse> {
  if (!(await getVerifiedSellerProfile(sellerId))) throw notFound(NOT_FOUND);
  const result = await listSellerModels({ sellerUserId: sellerId, q: query.q, page: query.page, pageSize: MODEL_LIST_PAGE_SIZE });
  return { ...result, page: query.page, pageSize: MODEL_LIST_PAGE_SIZE };
}

/**
 * One live product of a verified seller, with the seller's public name,
 * place and logo (29 Nov 2026). Not verified, not published, or another
 * seller's product: 404, the same answer for each.
 */
export async function getSellerProduct(sellerId: string, productId: string): Promise<PublicProductResponse> {
  const profile = await getVerifiedSellerProfile(sellerId);
  if (!profile) throw notFound(PRODUCT_NOT_FOUND);
  const product = await getPublishedProduct(sellerId, productId);
  if (!product) throw notFound(PRODUCT_NOT_FOUND);
  const [logos, kinds, managed] = await Promise.all([
    getPublicLogoUrls(profile.logoUploadId ? [profile.logoUploadId] : []),
    getSellerKinds([sellerId]),
    getManagedSellerIds([sellerId]),
  ]);
  return {
    product,
    seller: {
      id: profile.userId,
      companyName: profile.companyName,
      city: profile.city,
      countryName: countryName(profile.country),
      logoUrl: profile.logoUploadId ? (logos.get(profile.logoUploadId) ?? null) : null,
      isManufacturer: kinds.get(sellerId) === "manufacturer",
      isManaged: managed.has(sellerId),
    },
  };
}

/**
 * Public part search (Day 8, the non-AI route): live products of VERIFIED
 * sellers only, best match first, with the seller's public name and place.
 */
export async function searchParts(query: PartSearchQuery): Promise<PartSearchResponse> {
  const verifiedIds = await listVerifiedSellerIds();
  const { items, total } = await searchLiveProducts({
    text: query.q,
    partNumber: query.partNumber,
    machine: query.machine,
    categoryId: query.category ?? null,
    filters: { partSource: query.partSource, condition: query.condition, brand: query.brand, make: query.make, availability: query.availability },
    sellerIds: verifiedIds,
    page: query.page,
    pageSize: PART_SEARCH_PAGE_SIZE,
  });
  const sellerIds = items.map((item) => item.sellerUserId);
  const [profiles, kinds] = await Promise.all([getVerifiedSellerProfiles(sellerIds), getSellerKinds(sellerIds)]);
  return {
    // A seller un-verified between the two reads is left out, never shown.
    items: items.flatMap(({ sellerUserId, ...item }) => {
      const profile = profiles.get(sellerUserId);
      return profile
        ? [
            {
              ...item,
              seller: {
                id: profile.userId,
                companyName: profile.companyName,
                city: profile.city,
                countryName: countryName(profile.country),
                isManufacturer: kinds.get(sellerUserId) === "manufacturer",
              },
            },
          ]
        : [];
    }),
    total,
    page: query.page,
    pageSize: PART_SEARCH_PAGE_SIZE,
  };
}
