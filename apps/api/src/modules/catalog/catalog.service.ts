import {
  normalizeFitment,
  normalizePartNumber,
  PRODUCT_LIMITS,
  toMinor,
  type Category,
  type Product,
  type ProductData,
  type ProductFilters,
  type SellerModel,
  fitmentLabel,
  PACK_UNITS,
  type ProductListQuery,
  type ProductListResponse,
  type ProductStatus,
  type ProductStatusAction,
  type ProductSummary,
  type PartMatch,
  type PartSearchResult,
  type PublicProductCard,
  type PublicProductDetail,
} from "../../schemas";
import type { CategoryRow, ProductRow } from "../../db/schema";
import { badRequest, conflict, forbidden, notFound } from "../../shared/errors";
import { isSellerVerified } from "../seller";
import { attachUpload, getProductPhotoUrls } from "../upload";
import * as repo from "./catalog.repository";

/**
 * Catalog module: categories and the seller's products (Day 5).
 *
 * Rules:
 * - A seller sees and changes only their own products (a product of
 *   another seller looks exactly like one that does not exist).
 * - Products start as drafts. Only a VERIFIED seller can publish, and a
 *   published product needs at least one photo.
 * - Status changes follow STATUS_TRANSITIONS only.
 * - Products are never deleted: archived instead.
 * - Prices are typed as text and converted to integer baisa here (OMR only
 *   for the MVP); the client never sends an amount in minor units.
 * - An edit names the version it started from; a stale edit is refused.
 */

/** OMR only for the market test (developer decision, 14 Nov 2026). */
export const PRODUCT_CURRENCY = "OMR" as const;

/** Products per seller, archived ones included (abuse cap; raise when a real seller needs more). */
export const MAX_PRODUCTS_PER_SELLER = 5_000;

/** The one place that says which status changes are allowed. */
export const STATUS_TRANSITIONS: Record<ProductStatusAction, { from: ProductStatus[]; to: ProductStatus }> = {
  publish: { from: ["draft"], to: "published" },
  unpublish: { from: ["published"], to: "draft" },
  archive: { from: ["draft", "published"], to: "archived" },
  restore: { from: ["archived"], to: "draft" },
};

const NOT_FOUND = "Product not found";

// ---------------------------------------------------------------- categories

const toCategory = (row: CategoryRow): Category => ({ id: row.id, slug: row.slug, name: row.name });

export async function listCategories(): Promise<Category[]> {
  return (await repo.listCategories()).map(toCategory);
}

// ---------------------------------------------------------------- mapping

async function toProducts(rows: ProductRow[]): Promise<Product[]> {
  const ids = rows.map((row) => row.id);
  const [children, categoryRows] = await Promise.all([repo.findChildren(ids), repo.findCategories([...new Set(rows.map((r) => r.categoryId))])]);
  const photoUrls = await getProductPhotoUrls(children.photos.map((photo) => photo.uploadId));
  const categoryById = new Map(categoryRows.map((row) => [row.id, toCategory(row)]));
  return rows.map((row) => {
    const category = categoryById.get(row.categoryId);
    if (!category) throw new Error(`Category ${row.categoryId} missing`);
    return {
      id: row.id,
      status: row.status,
      name: row.name,
      category,
      partNumbers: children.partNumbers.filter((p) => p.productId === row.id).map((p) => p.value),
      brand: row.brand,
      partSource: row.partSource,
      condition: row.condition,
      sku: row.sku,
      price: row.priceAmount !== null && row.priceCurrency ? { amountMinor: row.priceAmount, currency: PRODUCT_CURRENCY } : null,
      unit: row.unit,
      unitsPerPack: row.unitsPerPack,
      minOrderQuantity: row.minOrderQuantity,
      stockQuantity: row.stockQuantity,
      availability: row.availability,
      leadTimeDays: row.leadTimeDays,
      warrantyMonths: row.warrantyMonths,
      originCountry: row.originCountry,
      weightGrams: row.weightGrams,
      dimensionsMm:
        row.lengthMm !== null && row.widthMm !== null && row.heightMm !== null ? { length: row.lengthMm, width: row.widthMm, height: row.heightMm } : null,
      description: row.description,
      fitments: children.fitments
        .filter((f) => f.productId === row.id)
        .map((f) => ({ make: f.make, model: f.model, yearFrom: f.yearFrom, yearTo: f.yearTo })),
      photos: children.photos
        .filter((photo) => photo.productId === row.id)
        .flatMap((photo) => {
          const urls = photoUrls.get(photo.uploadId);
          return urls ? [{ uploadId: photo.uploadId, ...urls }] : [];
        }),
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      publishedAt: row.publishedAt?.toISOString() ?? null,
    };
  });
}

async function toProduct(row: ProductRow): Promise<Product> {
  const [product] = await toProducts([row]);
  if (!product) throw new Error("Product mapping failed");
  return product;
}

/** The seller's own product, or 404 (also for another seller's product: no hint that it exists). */
async function ownProduct(sellerUserId: string, productId: string): Promise<ProductRow> {
  const row = await repo.findProduct(productId);
  if (!row || row.sellerUserId !== sellerUserId) throw notFound(NOT_FOUND);
  return row;
}

// ---------------------------------------------------------------- input

/** Validated input -> database fields. Server-side price conversion; OMR only. */
function toFields(input: ProductData): repo.ProductFields {
  let priceAmount: number | null = null;
  if (input.price !== null) {
    try {
      priceAmount = toMinor(input.price, PRODUCT_CURRENCY);
    } catch {
      throw badRequest("Enter a price such as 120.000 (OMR, up to 3 decimals)", [{ path: "price", message: "Not a valid OMR amount" }]);
    }
    if (priceAmount <= 0) throw badRequest("The price must be more than zero", [{ path: "price", message: "Must be more than zero" }]);
    if (priceAmount > PRODUCT_LIMITS.maxPriceMinor) throw badRequest("The price is too high", [{ path: "price", message: "Too high" }]);
  }
  return {
    name: input.name,
    categoryId: input.categoryId,
    brand: input.brand,
    partSource: input.partSource,
    condition: input.condition,
    sku: input.sku,
    priceAmount,
    priceCurrency: priceAmount === null ? null : PRODUCT_CURRENCY,
    unit: input.unit,
    unitsPerPack: PACK_UNITS.includes(input.unit) ? input.unitsPerPack : 1,
    minOrderQuantity: input.minOrderQuantity,
    stockQuantity: input.stockQuantity,
    availability: input.availability,
    leadTimeDays: input.availability === "on_order" ? input.leadTimeDays : null,
    warrantyMonths: input.warrantyMonths,
    originCountry: input.originCountry,
    weightGrams: input.weightGrams,
    lengthMm: input.dimensionsMm?.length ?? null,
    widthMm: input.dimensionsMm?.width ?? null,
    heightMm: input.dimensionsMm?.height ?? null,
    description: input.description,
  };
}

function toChildren(input: ProductData): repo.ProductChildren {
  return {
    partNumbers: input.partNumbers.map((value) => ({ value, normalized: normalizePartNumber(value) })),
    fitments: input.fitments.map((fit) => ({
      make: fit.make,
      model: fit.model,
      yearFrom: fit.yearFrom,
      yearTo: fit.yearFrom === null ? null : fit.yearTo,
      normalized: normalizeFitment(fit.make, fit.model),
    })),
    photoUploadIds: input.photoUploadIds,
  };
}

async function requireCategory(categoryId: string): Promise<void> {
  if (!(await repo.findCategory(categoryId))) {
    throw badRequest("Choose a category from the list", [{ path: "categoryId", message: "Choose a category from the list" }]);
  }
}

/**
 * Photos must be the seller's own ready product photos. New ones are
 * attached here (owner, purpose and "only once" are checked by the upload
 * module); ones already on THIS product are kept; one used by another
 * product is refused.
 */
async function preparePhotos(sellerUserId: string, productId: string | null, uploadIds: string[], current: string[]): Promise<void> {
  const elsewhere = await repo.findPhotosUsedElsewhere(uploadIds, productId);
  if (elsewhere.length > 0) throw badRequest("A photo belongs to another product. Upload it again for this one.");
  for (const uploadId of uploadIds) {
    if (current.includes(uploadId)) continue;
    await attachUpload(sellerUserId, uploadId, "product_photo");
  }
}

// ---------------------------------------------------------------- seller actions

export async function createProduct(sellerUserId: string, input: ProductData, now = new Date()): Promise<Product> {
  const counts = await repo.countSellerProducts(sellerUserId);
  if (counts.all + counts.archived >= MAX_PRODUCTS_PER_SELLER) {
    throw forbidden(`You have reached the limit of ${MAX_PRODUCTS_PER_SELLER} products. Contact Muhrak support to raise it.`);
  }
  await requireCategory(input.categoryId);
  const fields = toFields(input);
  await preparePhotos(sellerUserId, null, input.photoUploadIds, []);
  const row = await repo.inTransaction(async (tx) => {
    const created = await repo.insertProduct(tx, { ...fields, sellerUserId, at: now });
    await repo.replaceChildren(tx, created.id, toChildren(input));
    return created;
  });
  return toProduct(row);
}

export async function getProduct(sellerUserId: string, productId: string): Promise<Product> {
  return toProduct(await ownProduct(sellerUserId, productId));
}

export async function updateProduct(
  sellerUserId: string,
  productId: string,
  update: { version: number; product: ProductData },
  now = new Date(),
): Promise<Product> {
  const current = await ownProduct(sellerUserId, productId);
  if (current.status === "archived") throw conflict("Restore this product before editing it.");
  if (current.version !== update.version) throw staleEdit();
  if (current.status === "published" && update.product.photoUploadIds.length === 0) {
    throw badRequest("A live product needs at least one photo. Add a photo, or unpublish it first.");
  }
  await requireCategory(update.product.categoryId);
  const fields = toFields(update.product);
  const existingPhotos = (await repo.findChildren([productId])).photos.map((photo) => photo.uploadId);
  await preparePhotos(sellerUserId, productId, update.product.photoUploadIds, existingPhotos);

  const row = await repo.inTransaction(async (tx) => {
    const saved = await repo.updateProductFields(tx, { id: productId, sellerUserId, version: update.version, fields, at: now });
    if (!saved) throw staleEdit();
    await repo.replaceChildren(tx, productId, toChildren(update.product));
    return saved;
  });
  return toProduct(row);
}

function staleEdit() {
  return conflict("This product was changed in another window. Reload it to see the latest version, then make your change again.");
}

export async function changeProductStatus(
  sellerUserId: string,
  productId: string,
  action: ProductStatusAction,
  now = new Date(),
): Promise<Product> {
  const current = await ownProduct(sellerUserId, productId);
  const transition = STATUS_TRANSITIONS[action];
  if (!transition.from.includes(current.status)) {
    throw conflict(`This product is ${current.status === "published" ? "live" : current.status}; it cannot be ${PAST[action]} now.`);
  }
  if (action === "publish") {
    if (!(await isSellerVerified(sellerUserId))) {
      throw forbidden("Only verified sellers can publish products. Finish verification first; you can keep this product as a draft.");
    }
    if ((await repo.findChildren([productId])).photos.length === 0) {
      throw badRequest("Add at least one photo before publishing.");
    }
  }
  const row = await repo.changeStatus({ id: productId, sellerUserId, from: transition.from, to: transition.to, at: now });
  // Another request changed it in between (double click, second tab).
  if (!row) throw conflict("This product was just changed. Reload to see its current state.");
  return toProduct(row);
}

const PAST: Record<ProductStatusAction, string> = {
  publish: "published",
  unpublish: "unpublished",
  archive: "archived",
  restore: "restored",
};

// ---------------------------------------------------------------- list

function encodeCursor(row: ProductRow): string {
  return Buffer.from(JSON.stringify([row.updatedAt.toISOString(), row.id])).toString("base64url");
}

function decodeCursor(cursor: string | undefined): repo.ListCursor | null {
  if (!cursor) return null;
  try {
    const [at, id] = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as [unknown, unknown];
    const date = typeof at === "string" ? new Date(at) : null;
    if (!date || Number.isNaN(date.getTime()) || typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("bad");
    return { at: date, id };
  } catch {
    throw badRequest("This page link is not valid. Go back to the first page.");
  }
}

export async function listProducts(sellerUserId: string, query: ProductListQuery): Promise<ProductListResponse> {
  const text = query.q?.trim() ?? "";
  const rows = await repo.listSellerProducts({
    sellerUserId,
    filter: query.filter,
    q: text ? { text, partNumber: normalizePartNumber(text) } : null,
    cursor: decodeCursor(query.cursor),
    limit: query.limit + 1,
  });
  const page = rows.slice(0, query.limit);
  const [products, counts] = await Promise.all([toProducts(page), repo.countSellerProducts(sellerUserId)]);
  const items: ProductSummary[] = products.map((product) => ({
    id: product.id,
    status: product.status,
    name: product.name,
    partNumber: product.partNumbers[0] ?? null,
    sku: product.sku,
    categoryName: product.category.name,
    price: product.price,
    unit: product.unit,
    unitsPerPack: product.unitsPerPack,
    stockQuantity: product.stockQuantity,
    coverThumbUrl: product.photos[0]?.thumbUrl ?? null,
    updatedAt: product.updatedAt,
  }));
  const last = page.at(-1);
  return { items, nextCursor: rows.length > query.limit && last ? encodeCursor(last) : null, counts };
}

// ---------------------------------------------------------------- public storefront (for the storefront module)
// Callers pass only VERIFIED seller ids; everything here is published products only.

export interface SellerCatalogStats {
  productCount: number;
  mainCategory: string | null;
  coverPhotoUrl: string | null;
  /** Live products per category. */
  categories: { id: string; name: string; count: number }[];
}

export async function getSellerCatalogStats(sellerIds: string[]): Promise<Map<string, SellerCatalogStats>> {
  const [counts, newest] = await Promise.all([repo.countPublishedBySellerAndCategory(sellerIds), repo.findNewestPublishedPerSeller(sellerIds)]);
  const categoryRows = await repo.findCategories([...new Set(counts.map((row) => row.categoryId))]);
  const categoryName = new Map(categoryRows.map((row) => [row.id, row.name]));
  const covers = await repo.findChildren(newest.map((row) => row.productId));
  const coverUpload = new Map(newest.map((row) => [row.sellerUserId, covers.photos.find((photo) => photo.productId === row.productId)?.uploadId]));
  const urls = await getProductPhotoUrls([...coverUpload.values()].filter((id): id is string => Boolean(id)));

  const result = new Map<string, SellerCatalogStats>();
  for (const sellerId of sellerIds) {
    const rows = counts.filter((row) => row.sellerUserId === sellerId).sort((a, b) => b.count - a.count);
    const cover = coverUpload.get(sellerId);
    result.set(sellerId, {
      productCount: rows.reduce((sum, row) => sum + row.count, 0),
      mainCategory: rows[0] ? (categoryName.get(rows[0].categoryId) ?? null) : null,
      coverPhotoUrl: cover ? (urls.get(cover)?.url ?? null) : null,
      categories: rows.map((row) => ({ id: row.categoryId, name: categoryName.get(row.categoryId) ?? "", count: row.count })),
    });
  }
  return result;
}

/** Directory tabs: for each category, how many of these sellers have live products in it. */
export async function countSellersPerCategory(sellerIds: string[]): Promise<{ id: string; name: string; count: number }[]> {
  const counts = await repo.countPublishedBySellerAndCategory(sellerIds);
  const sellersPerCategory = new Map<string, Set<string>>();
  for (const row of counts) {
    const set = sellersPerCategory.get(row.categoryId) ?? new Set<string>();
    set.add(row.sellerUserId);
    sellersPerCategory.set(row.categoryId, set);
  }
  const categories = await repo.listCategories();
  return categories.flatMap((category) => {
    const count = sellersPerCategory.get(category.id)?.size ?? 0;
    return count > 0 ? [{ id: category.id, name: category.name, count }] : [];
  });
}

export function sellersPublishingInCategory(categoryId: string, sellerIds: string[]): Promise<string[]> {
  return repo.findSellersPublishingInCategory(categoryId, sellerIds);
}

/** Sellers whose live products match a search by part number, machine (make/model) or part brand. */
export function sellersMatchingProductText(text: string, sellerIds: string[]): Promise<string[]> {
  const brandPattern = likeContains(text);
  return repo.findSellersByProductText(
    { partNumber: normalizePartNumber(text), fitment: text.toLowerCase().replace(/[^a-z0-9]/g, ""), brandPattern },
    sellerIds,
  );
}

const NEW_PRODUCT_DAYS = 30;

/** One page of a (verified) seller's live products, for their public profile. */
export async function listPublishedProducts(input: {
  sellerUserId: string;
  categoryId: string | null;
  filters?: ProductFilters;
  page: number;
  pageSize: number;
  now?: Date;
}): Promise<{ items: PublicProductCard[]; total: number }> {
  const { rows, total } = await repo.listPublishedForSeller({
    sellerUserId: input.sellerUserId,
    categoryId: input.categoryId,
    filters: toFilterSql(input.filters),
    offset: (input.page - 1) * input.pageSize,
    limit: input.pageSize,
  });
  const products = await toProducts(rows);
  const now = (input.now ?? new Date()).getTime();
  return {
    total,
    items: products.map((product) => ({
      id: product.id,
      name: product.name,
      partNumber: product.partNumbers[0] ?? null,
      categoryName: product.category.name,
      condition: product.condition,
      partSource: product.partSource,
      price: product.price,
      unit: product.unit,
      unitsPerPack: product.unitsPerPack,
      fitment: product.fitments[0] ? fitmentLabel(product.fitments[0]) : null,
      stockQuantity: product.stockQuantity,
      availability: product.availability,
      leadTimeDays: product.leadTimeDays,
      photoUrl: product.photos[0]?.url ?? null,
      isNew: product.publishedAt !== null && now - new Date(product.publishedAt).getTime() < NEW_PRODUCT_DAYS * 86_400_000,
    })),
  };
}

/**
 * One PUBLISHED product of this seller, for its public page (29 Nov 2026).
 * Undefined when it does not exist, is not published, or belongs to
 * another seller (so a product id cannot be read through another seller).
 */
export async function getPublishedProduct(sellerUserId: string, productId: string, now = new Date()): Promise<PublicProductDetail | undefined> {
  const row = await repo.findProduct(productId);
  if (!row || row.status !== "published" || row.sellerUserId !== sellerUserId) return undefined;
  const [product] = await toProducts([row]);
  if (!product) return undefined;
  return {
    id: product.id,
    name: product.name,
    partNumbers: product.partNumbers,
    brand: product.brand,
    partSource: product.partSource,
    categoryName: product.category.name,
    condition: product.condition,
    price: product.price,
    unit: product.unit,
    unitsPerPack: product.unitsPerPack,
    minOrderQuantity: product.minOrderQuantity,
    stockQuantity: product.stockQuantity,
    availability: product.availability,
    leadTimeDays: product.leadTimeDays,
    warrantyMonths: product.warrantyMonths,
    originCountry: product.originCountry,
    weightGrams: product.weightGrams,
    dimensionsMm: product.dimensionsMm,
    description: product.description,
    // Never the SKU: it is the seller's private stock code.
    fitments: product.fitments.map(fitmentLabel),
    photoUrls: product.photos.map((photo) => photo.url),
    isNew: product.publishedAt !== null && now.getTime() - new Date(product.publishedAt).getTime() < NEW_PRODUCT_DAYS * 86_400_000,
  };
}

// ---------------------------------------------------------------- public part search (for the storefront module)

const MATCH_BY_RANK: Record<repo.SearchMatchRank, PartMatch> = { 4: "exact", 3: "alternative", 2: "fits", 1: "related" };

/** Small words that say nothing about the part. */
const STOP_WORDS = new Set(["a", "an", "and", "or", "of", "for", "with", "the", "to", "in", "on", "by", "per"]);

/**
 * The words of a search: lower case, no small words, plural "s" dropped
 * ("filters" finds "filter"), at most 6.
 */
export function searchWords(text: string): string[] {
  const words = text
    .toLowerCase()
    .split(/[\s,/()]+/)
    .filter((word) => word.length >= 2 && !STOP_WORDS.has(word))
    .map((word) => (word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word));
  return [...new Set(words)].slice(0, 6);
}

/**
 * How many words a "related" part must have: all of one or two words; at
 * least half of three or more ("Air filter element" finds "Air Filter";
 * "Hydraulic oil filter" does not).
 */
export function minWordsFor(count: number): number {
  return count <= 2 ? count : Math.ceil(count / 2);
}

/** Escape LIKE wildcards so "50%" searches for the text "50%". */
function likeContains(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

export interface LiveProductMatch extends Omit<PartSearchResult, "seller"> {
  sellerUserId: string;
}

/**
 * Live products of the given (verified) sellers matching a buyer's search:
 * by part number (ignoring punctuation), machine, or every word in the
 * name, brand or machines. Strongest match first.
 *
 * `text` alone is tried as a part number, a machine and words. With
 * `partNumber` or `machine` given (photo search), each field is matched only
 * as itself and `text` is the part name; a machine match then also needs
 * the name to match, so "Fits your machine" means this kind of part for
 * this machine, not any part of it.
 */
export async function searchLiveProducts(input: {
  text?: string;
  partNumber?: string;
  machine?: string;
  categoryId: string | null;
  filters?: ProductFilters;
  sellerIds: string[];
  page: number;
  pageSize: number;
}): Promise<{ items: LiveProductMatch[]; total: number }> {
  const text = input.text?.trim() ?? "";
  const fields = input.partNumber !== undefined || input.machine !== undefined;
  const words = searchWords(text);
  const machine = fields ? (input.machine ?? "") : text;
  const { rows, total } = await repo.searchPublishedProducts({
    sellerIds: input.sellerIds,
    categoryId: input.categoryId,
    filters: toFilterSql(input.filters),
    partNumber: normalizePartNumber(fields ? (input.partNumber ?? "") : text),
    fitment: machine.toLowerCase().replace(/[^a-z0-9]/g, ""),
    fitsNeedsWords: fields && words.length > 0,
    wordPatterns: words.map(likeContains),
    minWords: minWordsFor(words.length),
    // Shorter fragments ("50") would match inside too many model names.
    wordFitments: words.map((word) => {
      const fit = word.replace(/[^a-z0-9]/g, "");
      return fit.length >= 3 ? fit : "";
    }),
    offset: (input.page - 1) * input.pageSize,
    limit: input.pageSize,
  });
  const byId = new Map((await repo.findProductsByIds(rows.map((row) => row.id))).map((row) => [row.id, row]));
  const ordered = rows.flatMap((row) => {
    const product = byId.get(row.id);
    return product && product.status === "published" ? [{ product, rank: row.rank }] : [];
  });
  const mapped = await toProducts(ordered.map((entry) => entry.product));
  return {
    total,
    items: mapped.map((product, index) => {
      const entry = ordered[index]!;
      const fit = product.fitments[0];
      return {
        productId: product.id,
        sellerUserId: entry.product.sellerUserId,
        name: product.name,
        partNumber: product.partNumbers[0] ?? null,
        brand: product.brand,
        condition: product.condition,
        partSource: product.partSource,
        categoryName: product.category.name,
        fitment: fit ? fitmentLabel(fit) : null,
        price: product.price,
        unit: product.unit,
        unitsPerPack: product.unitsPerPack,
        minOrderQuantity: product.minOrderQuantity,
        stockQuantity: product.stockQuantity,
        availability: product.availability,
        leadTimeDays: product.leadTimeDays,
        photoUrl: product.photos[0]?.thumbUrl ?? null,
        match: MATCH_BY_RANK[entry.rank],
      };
    }),
  };
}

// ---------------------------------------------------------------- for the rfq module

/** A LIVE product a buyer can ask a quote for, or undefined (unknown, draft or archived). */
export async function getLiveProductForRfq(
  productId: string,
): Promise<{ id: string; sellerUserId: string; name: string; unit: ProductRow["unit"]; minOrderQuantity: number } | undefined> {
  const row = await repo.findProduct(productId);
  if (!row || row.status !== "published") return undefined;
  return { id: row.id, sellerUserId: row.sellerUserId, name: row.name, unit: row.unit, minOrderQuantity: row.minOrderQuantity };
}

/** Name and cover thumbnail of products, whatever their status (old requests keep showing them). */
export async function getProductSnapshots(ids: string[]): Promise<Map<string, { id: string; name: string; photoUrl: string | null }>> {
  const rows = await repo.findProductsByIds([...new Set(ids)]);
  const photos = (await repo.findChildren(rows.map((row) => row.id))).photos;
  const covers = new Map<string, string>();
  for (const photo of photos) if (!covers.has(photo.productId)) covers.set(photo.productId, photo.uploadId);
  const urls = await getProductPhotoUrls([...covers.values()]);
  return new Map(
    rows.map((row) => {
      const cover = covers.get(row.id);
      return [row.id, { id: row.id, name: row.name, photoUrl: cover ? (urls.get(cover)?.thumbUrl ?? null) : null }];
    }),
  );
}

/**
 * For the document module (8 Dec 2026): which of these products belong to
 * this seller, with their names (any status). Ids of other sellers' products
 * or of no product are simply absent, so the caller can refuse them.
 */
export async function getOwnedProductNames(sellerUserId: string, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await repo.findProductsByIds([...new Set(ids)]);
  return new Map(rows.filter((row) => row.sellerUserId === sellerUserId).map((row) => [row.id, row.name]));
}

/** For the document module: is this product published and this seller's (public product pages)? */
export async function isPublishedProductOf(sellerUserId: string, productId: string): Promise<boolean> {
  const row = await repo.findProduct(productId);
  return row !== undefined && row.status === "published" && row.sellerUserId === sellerUserId;
}

// ---------------------------------------------------------------- model list (8 Dec 2026)

/**
 * One page of a seller's Model list: each live product by its code (main
 * part number, or its name when it has none), grouped by category name.
 * The caller checks that the store is public.
 */
export async function listSellerModels(input: { sellerUserId: string; q: string | undefined; page: number; pageSize: number }): Promise<{ items: SellerModel[]; total: number }> {
  const search = input.q ? { normalized: normalizePartNumber(input.q), text: input.q } : null;
  const { rows, total } = await repo.listModelsForSeller({
    sellerUserId: input.sellerUserId,
    search,
    offset: (input.page - 1) * input.pageSize,
    limit: input.pageSize,
  });
  return {
    total,
    items: rows.map((row) => ({ productId: row.productId, code: row.code ?? row.name, name: row.name, categoryName: row.categoryName })),
  };
}

// ---------------------------------------------------------------- filters and brands

/** Buyer filters -> what the repository matches (brand and make ignore case; make on the normalised machine). */
function toFilterSql(filters: ProductFilters | undefined): repo.ProductFilterSql {
  return {
    partSource: filters?.partSource ?? null,
    condition: filters?.condition ?? null,
    availability: filters?.availability ?? null,
    brand: filters?.brand ? filters.brand.toLowerCase() : null,
    make: filters?.make ? filters.make.toLowerCase().replace(/[^a-z0-9]/g, "") || null : null,
  };
}

/**
 * Brand suggestions for the product form (8 Dec 2026): brands already used
 * on live products, plus the seller's own (drafts included), that start with
 * what was typed. Brands are public facts on product pages.
 */
export async function suggestBrands(sellerUserId: string, prefix: string): Promise<string[]> {
  const text = prefix.trim().toLowerCase();
  if (text.length === 0) return [];
  return repo.findBrandsStartingWith(sellerUserId, text.replace(/[\\%_]/g, (char) => `\\${char}`), 8);
}
