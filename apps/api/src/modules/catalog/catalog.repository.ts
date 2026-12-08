import { and, asc, desc, eq, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "../../db/client";
import { escapeLike } from "../../shared/like";
import {
  categories,
  productFitments,
  productPartNumbers,
  productPhotos,
  products,
  type CategoryRow,
  type ProductFitmentRow,
  type ProductPartNumberRow,
  type ProductPhotoRow,
  type ProductRow,
} from "../../db/schema";

/** Repository layer: database queries only. No business rules. */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(work);
}

// ---------------------------------------------------------------- categories

export async function listCategories(): Promise<CategoryRow[]> {
  return db.select().from(categories).orderBy(asc(categories.sortOrder), asc(categories.name));
}

export async function findCategory(id: string): Promise<CategoryRow | undefined> {
  const rows = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
  return rows[0];
}

export async function findCategories(ids: string[]): Promise<CategoryRow[]> {
  if (ids.length === 0) return [];
  return db.select().from(categories).where(inArray(categories.id, ids));
}

// ---------------------------------------------------------------- products

export type ProductFields = Omit<
  typeof products.$inferInsert,
  "id" | "sellerUserId" | "status" | "version" | "publishedAt" | "archivedAt" | "createdAt" | "updatedAt"
>;

export interface ProductChildren {
  partNumbers: { value: string; normalized: string }[];
  fitments: { make: string; model: string; yearFrom: number | null; yearTo: number | null; normalized: string }[];
  photoUploadIds: string[];
}

/** Buyer filters, already normalised by the service (brand lower case, make letters and digits only). */
export interface ProductFilterSql {
  partSource: ProductRow["partSource"] | null;
  condition: ProductRow["condition"] | null;
  availability: ProductRow["availability"] | null;
  brand: string | null;
  make: string | null;
}

/** The filters as one condition over the given product columns (bound parameters only). */
function filterSql(
  filters: ProductFilterSql | undefined,
  col: { id: SQL; partSource: SQL; condition: SQL; availability: SQL; brand: SQL },
): SQL | undefined {
  if (!filters) return undefined;
  const parts: SQL[] = [];
  if (filters.partSource) parts.push(sql`${col.partSource} = ${filters.partSource}`);
  if (filters.condition) parts.push(sql`${col.condition} = ${filters.condition}`);
  if (filters.availability) parts.push(sql`${col.availability} = ${filters.availability}`);
  // "fleet" finds Fleetguard: the brand starts with it (LIKE wildcards in the text escaped).
  if (filters.brand) parts.push(sql`lower(${col.brand}) like ${`${escapeLike(filters.brand)}%`}`);
  // "Volvo" matches every Volvo machine ("volvoec210"): the stored make + model, normalised, starts with it.
  if (filters.make) {
    parts.push(sql`exists (select 1 from ${productFitments} f where f.product_id = ${col.id} and f.normalized like ${`${filters.make}%`})`);
  }
  return parts.length > 0 ? sql.join(parts, sql` and `) : undefined;
}

const PRODUCT_COLUMNS = {
  id: sql`${products.id}`,
  partSource: sql`${products.partSource}`,
  condition: sql`${products.condition}`,
  availability: sql`${products.availability}`,
  brand: sql`${products.brand}`,
};
const ALIAS_COLUMNS = { id: sql`p.id`, partSource: sql`p.part_source`, condition: sql`p.condition`, availability: sql`p.availability`, brand: sql`p.brand` };

export async function insertProduct(tx: Tx, values: ProductFields & { sellerUserId: string; at: Date }): Promise<ProductRow> {
  const { at, ...fields } = values;
  const rows = await tx
    .insert(products)
    .values({ ...fields, status: "draft", createdAt: at, updatedAt: at })
    .returning();
  const row = rows[0];
  if (!row) throw new Error("Insert into products returned no row");
  return row;
}

export async function findProduct(id: string): Promise<ProductRow | undefined> {
  const rows = await db.select().from(products).where(eq(products.id, id)).limit(1);
  return rows[0];
}

/**
 * Save new fields only if the product is still at `version` and still the
 * seller's (one atomic update: two tabs cannot overwrite each other).
 * Returns undefined if another edit came first.
 */
export async function updateProductFields(
  tx: Tx,
  input: { id: string; sellerUserId: string; version: number; fields: ProductFields; at: Date },
): Promise<ProductRow | undefined> {
  const rows = await tx
    .update(products)
    .set({ ...input.fields, version: input.version + 1, updatedAt: input.at })
    .where(and(eq(products.id, input.id), eq(products.sellerUserId, input.sellerUserId), eq(products.version, input.version)))
    .returning();
  return rows[0];
}

/**
 * Move a product between statuses only from an allowed status (conditional
 * update: a double click or two tabs cannot apply a change twice).
 */
export async function changeStatus(input: {
  id: string;
  sellerUserId: string;
  from: ProductRow["status"][];
  to: ProductRow["status"];
  at: Date;
}): Promise<ProductRow | undefined> {
  const rows = await db
    .update(products)
    .set({
      status: input.to,
      version: sql`${products.version} + 1`,
      updatedAt: input.at,
      ...(input.to === "published" ? { publishedAt: input.at } : {}),
      ...(input.to === "archived" ? { archivedAt: input.at } : { archivedAt: null }),
    })
    .where(and(eq(products.id, input.id), eq(products.sellerUserId, input.sellerUserId), inArray(products.status, input.from)))
    .returning();
  return rows[0];
}

/** Replace part numbers, machines and photo order (attributes of the product, not separate records). */
export async function replaceChildren(tx: Tx, productId: string, children: ProductChildren): Promise<void> {
  await tx.delete(productPartNumbers).where(eq(productPartNumbers.productId, productId));
  await tx.delete(productFitments).where(eq(productFitments.productId, productId));
  await tx.delete(productPhotos).where(eq(productPhotos.productId, productId));
  if (children.partNumbers.length > 0) {
    await tx.insert(productPartNumbers).values(children.partNumbers.map((part, position) => ({ productId, ...part, position })));
  }
  if (children.fitments.length > 0) {
    await tx.insert(productFitments).values(children.fitments.map((fit, position) => ({ productId, ...fit, position })));
  }
  if (children.photoUploadIds.length > 0) {
    await tx.insert(productPhotos).values(children.photoUploadIds.map((uploadId, position) => ({ productId, uploadId, position })));
  }
}

export async function findChildren(productIds: string[]): Promise<{
  partNumbers: ProductPartNumberRow[];
  fitments: ProductFitmentRow[];
  photos: ProductPhotoRow[];
}> {
  if (productIds.length === 0) return { partNumbers: [], fitments: [], photos: [] };
  const [partNumbers, fitments, photos] = await Promise.all([
    db.select().from(productPartNumbers).where(inArray(productPartNumbers.productId, productIds)).orderBy(asc(productPartNumbers.position)),
    db.select().from(productFitments).where(inArray(productFitments.productId, productIds)).orderBy(asc(productFitments.position)),
    db.select().from(productPhotos).where(inArray(productPhotos.productId, productIds)).orderBy(asc(productPhotos.position)),
  ]);
  return { partNumbers, fitments, photos };
}

/** Photo upload ids already used by OTHER products (an upload belongs to one product). */
export async function findPhotosUsedElsewhere(uploadIds: string[], productId: string | null): Promise<string[]> {
  if (uploadIds.length === 0) return [];
  const rows = await db
    .select({ uploadId: productPhotos.uploadId })
    .from(productPhotos)
    .where(and(inArray(productPhotos.uploadId, uploadIds), productId ? ne(productPhotos.productId, productId) : undefined));
  return rows.map((row) => row.uploadId);
}

export interface ListCursor {
  at: Date;
  id: string;
}

export type ListFilter = "all" | "published" | "draft" | "out_of_stock" | "archived";

function filterCondition(filter: ListFilter) {
  switch (filter) {
    case "all":
      return ne(products.status, "archived");
    case "published":
      return eq(products.status, "published");
    case "draft":
      return eq(products.status, "draft");
    case "archived":
      return eq(products.status, "archived");
    case "out_of_stock":
      return and(ne(products.status, "archived"), eq(products.stockQuantity, 0));
  }
}

/**
 * One page of a seller's products, most recently changed first (keyset on
 * updated_at, id; backed by products_seller_status_updated_idx). `q`
 * matches the name, or a part number ignoring punctuation.
 */
export async function listSellerProducts(input: {
  sellerUserId: string;
  filter: ListFilter;
  q: { text: string; partNumber: string } | null;
  cursor: ListCursor | null;
  limit: number;
}): Promise<ProductRow[]> {
  const { q, cursor } = input;
  const search = q
    ? or(
        ilike(products.name, `%${escapeLike(q.text)}%`),
        // The seller's own stock code (seller side only).
        ilike(products.sku, `${escapeLike(q.text)}%`),
        q.partNumber
          ? sql`exists (select 1 from ${productPartNumbers} where ${productPartNumbers.productId} = ${products.id} and ${productPartNumbers.normalized} like ${`${q.partNumber}%`})`
          : undefined,
      )
    : undefined;
  return db
    .select()
    .from(products)
    .where(
      and(
        eq(products.sellerUserId, input.sellerUserId),
        filterCondition(input.filter),
        search,
        cursor ? sql`(${products.updatedAt}, ${products.id}) < (${cursor.at}, ${cursor.id})` : undefined,
      ),
    )
    .orderBy(desc(products.updatedAt), desc(products.id))
    .limit(input.limit);
}

/** Counts for the list tabs. */
export async function countSellerProducts(sellerUserId: string): Promise<Record<ListFilter, number>> {
  const rows = await db
    .select({
      all: sql<number>`count(*) filter (where ${products.status} <> 'archived')::int`,
      published: sql<number>`count(*) filter (where ${products.status} = 'published')::int`,
      draft: sql<number>`count(*) filter (where ${products.status} = 'draft')::int`,
      archived: sql<number>`count(*) filter (where ${products.status} = 'archived')::int`,
      out_of_stock: sql<number>`count(*) filter (where ${products.status} <> 'archived' and ${products.stockQuantity} = 0)::int`,
    })
    .from(products)
    .where(eq(products.sellerUserId, sellerUserId));
  return rows[0] ?? { all: 0, published: 0, draft: 0, archived: 0, out_of_stock: 0 };
}

// ---------------------------------------------------------------- public storefront (published products only)

const published = eq(products.status, "published");

/** Live products per seller, and per seller and category (for the card's main category). */
export async function countPublishedBySellerAndCategory(sellerIds: string[]): Promise<{ sellerUserId: string; categoryId: string; count: number }[]> {
  if (sellerIds.length === 0) return [];
  return db
    .select({ sellerUserId: products.sellerUserId, categoryId: products.categoryId, count: sql<number>`count(*)::int` })
    .from(products)
    .where(and(published, inArray(products.sellerUserId, sellerIds)))
    .groupBy(products.sellerUserId, products.categoryId);
}

/** The newest live product of each seller (its first photo is the directory card image). */
export async function findNewestPublishedPerSeller(sellerIds: string[]): Promise<{ sellerUserId: string; productId: string }[]> {
  if (sellerIds.length === 0) return [];
  const rows = await db.execute<{ seller_user_id: string; id: string }>(sql`
    select distinct on (${products.sellerUserId}) ${products.sellerUserId} as seller_user_id, ${products.id} as id
    from ${products}
    where ${products.status} = 'published' and ${inArray(products.sellerUserId, sellerIds)}
      and exists (select 1 from ${productPhotos} where ${productPhotos.productId} = ${products.id})
    order by ${products.sellerUserId}, ${products.publishedAt} desc
  `);
  return rows.rows.map((row) => ({ sellerUserId: row.seller_user_id, productId: row.id }));
}

/** Sellers (among `sellerIds`) with at least one live product in the category. */
export async function findSellersPublishingInCategory(categoryId: string, sellerIds: string[]): Promise<string[]> {
  if (sellerIds.length === 0) return [];
  const rows = await db
    .selectDistinct({ sellerUserId: products.sellerUserId })
    .from(products)
    .where(and(published, eq(products.categoryId, categoryId), inArray(products.sellerUserId, sellerIds)));
  return rows.map((row) => row.sellerUserId);
}

/** Sellers (among `sellerIds`) with a live product matching a part number, a machine or a part brand. */
export async function findSellersByProductText(
  input: { partNumber: string; fitment: string; brandPattern: string },
  sellerIds: string[],
): Promise<string[]> {
  if (sellerIds.length === 0) return [];
  const rows = await db
    .selectDistinct({ sellerUserId: products.sellerUserId })
    .from(products)
    .where(
      and(
        published,
        inArray(products.sellerUserId, sellerIds),
        or(
          ilike(products.brand, input.brandPattern),
          input.partNumber
            ? sql`exists (select 1 from ${productPartNumbers} where ${productPartNumbers.productId} = ${products.id} and ${productPartNumbers.normalized} like ${`${input.partNumber}%`})`
            : undefined,
          input.fitment
            ? sql`exists (select 1 from ${productFitments} where ${productFitments.productId} = ${products.id} and ${productFitments.normalized} like ${`%${input.fitment}%`})`
            : undefined,
        ),
      ),
    );
  return rows.map((row) => row.sellerUserId);
}

/** One page of a seller's live products, newest first. */
export async function listPublishedForSeller(input: {
  sellerUserId: string;
  categoryId: string | null;
  filters?: ProductFilterSql;
  offset: number;
  limit: number;
}): Promise<{ rows: ProductRow[]; total: number }> {
  const where = and(
    published,
    eq(products.sellerUserId, input.sellerUserId),
    input.categoryId ? eq(products.categoryId, input.categoryId) : undefined,
    filterSql(input.filters, PRODUCT_COLUMNS),
  );
  const [rows, counted] = await Promise.all([
    db.select().from(products).where(where).orderBy(desc(products.publishedAt), desc(products.id)).offset(input.offset).limit(input.limit),
    db.select({ count: sql<number>`count(*)::int` }).from(products).where(where),
  ]);
  return { rows, total: counted[0]?.count ?? 0 };
}

/**
 * A seller's Model list (8 Dec 2026): live products with their main part
 * number and category, by category name then code. `search` matches the
 * normalised part number (contains) or the name (contains, wildcards
 * escaped). Bound parameters only.
 */
export async function listModelsForSeller(input: {
  sellerUserId: string;
  search: { normalized: string; text: string } | null;
  offset: number;
  limit: number;
}): Promise<{ rows: { productId: string; name: string; code: string | null; categoryName: string }[]; total: number }> {
  const pattern = input.search ? `%${escapeLike(input.search.text)}%` : null;
  const where = and(
    published,
    eq(products.sellerUserId, input.sellerUserId),
    input.search && pattern
      ? or(
          input.search.normalized ? sql`${productPartNumbers.normalized} like ${`%${input.search.normalized}%`}` : undefined,
          ilike(products.name, pattern),
        )
      : undefined,
  );
  const mainNumber = and(eq(productPartNumbers.productId, products.id), eq(productPartNumbers.position, 0));
  const [rows, counted] = await Promise.all([
    db
      .select({ productId: products.id, name: products.name, code: productPartNumbers.value, categoryName: categories.name })
      .from(products)
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .leftJoin(productPartNumbers, mainNumber)
      .where(where)
      .orderBy(asc(categories.name), sql`lower(coalesce(${productPartNumbers.value}, ${products.name}))`, asc(products.id))
      .offset(input.offset)
      .limit(input.limit),
    db.select({ count: sql<number>`count(*)::int` }).from(products).leftJoin(productPartNumbers, mainNumber).where(where),
  ]);
  return { rows, total: counted[0]?.count ?? 0 };
}

// ---------------------------------------------------------------- public part search

export type SearchMatchRank = 1 | 2 | 3 | 4;

/**
 * One page of live products of the given sellers matching a buyer's search,
 * strongest match first. Rank: 4 = main part number equal, 3 = another part
 * number equal or a part number starting with it, 2 = a machine it fits
 * contains it, 1 = enough of the words appear in its name, brand or
 * machines (`minWords`; developer report 19 Nov 2026: "Air filter element"
 * must find "Air Filter"). Within a rank: more words matched first, then the
 * searched category, then newest. The category only RAISES matches, it does
 * not hide others (an AI guess can differ from the seller's category). Every
 * value is a bound parameter (no SQL built from text).
 *
 * The word and machine matches are substring searches, so they read all
 * live products of these sellers (fine for the market test; a trigram
 * index is the next step when the catalogue grows).
 */
export async function searchPublishedProducts(input: {
  sellerIds: string[];
  /** Same-category matches rank first; null = no preference. */
  categoryId: string | null;
  /** Buyer filters: only matching products are shown. */
  filters?: ProductFilterSql;
  /** Normalised part number ("6020F4"); empty = no part number search. */
  partNumber: string;
  /** Normalised machine ("kobelcosk380"); empty = no machine search. */
  fitment: string;
  /** A machine match also needs the words to match (photo search with a part name). */
  fitsNeedsWords: boolean;
  /** ILIKE patterns, one per word, wildcards already escaped. */
  wordPatterns: string[];
  /** Normalised words, for matching machines word by word. */
  wordFitments: string[];
  /** How many of the words must match for a "related" part. */
  minWords: number;
  offset: number;
  limit: number;
}): Promise<{ rows: { id: string; rank: SearchMatchRank }[]; total: number }> {
  if (input.sellerIds.length === 0) return { rows: [], total: 0 };
  const pn = input.partNumber;
  const exact = pn
    ? sql`exists (select 1 from ${productPartNumbers} pn where pn.product_id = p.id and pn.normalized = ${pn} and pn.position = 0)`
    : sql`false`;
  const alternative = pn
    ? sql`exists (select 1 from ${productPartNumbers} pn where pn.product_id = p.id and (pn.normalized = ${pn} or (${pn.length >= 3} and pn.normalized like ${`${pn}%`})))`
    : sql`false`;
  const fitsMachine =
    input.fitment.length >= 3
      ? sql`exists (select 1 from ${productFitments} f where f.product_id = p.id and f.normalized like ${`%${input.fitment}%`})`
      : sql`false`;
  // How many of the words this product has (name, brand or a machine it fits).
  const hits =
    input.wordPatterns.length > 0
      ? sql.join(
          input.wordPatterns.map((pattern, index) => {
            const fit = input.wordFitments[index] ?? "";
            return sql`(case when (p.name ilike ${pattern} or coalesce(p.brand, '') ilike ${pattern}${
              fit ? sql` or exists (select 1 from ${productFitments} f where f.product_id = p.id and f.normalized like ${`%${fit}%`})` : sql``
            }) then 1 else 0 end)`;
          }),
          sql` + `,
        )
      : sql`0`;
  const words = input.wordPatterns.length > 0 ? sql`((${hits}) >= ${Math.max(1, input.minWords)})` : sql`false`;
  const fits = input.fitsNeedsWords ? sql`(${fitsMachine} and ${words})` : fitsMachine;
  const sameCategory = input.categoryId ? sql`(p.category_id = ${input.categoryId})` : sql`false`;
  const filtered = filterSql(input.filters, ALIAS_COLUMNS);
  const inSellers = inArray(sql`p.seller_user_id`, input.sellerIds);
  const seller = filtered ? sql`${inSellers} and ${filtered}` : inSellers;

  const result = await db.execute<{ id: string; rank: number; total: number }>(sql`
    with ranked as (
      select p.id, p.published_at,
        case when ${exact} then 4 when ${alternative} then 3 when ${fits} then 2 when ${words} then 1 else 0 end as rank,
        (${hits}) as hits,
        case when ${sameCategory} then 1 else 0 end as same_category
      from ${products} p
      where p.status = 'published' and ${seller}
    )
    select id, rank, (count(*) over ())::int as total
    from ranked
    where rank > 0
    order by rank desc, hits desc, same_category desc, published_at desc, id desc
    offset ${input.offset} limit ${input.limit}
  `);
  const rows = result.rows.map((row) => ({ id: String(row.id), rank: Number(row.rank) as SearchMatchRank }));
  let total = result.rows[0] ? Number(result.rows[0].total) : 0;
  // A page past the end has no rows to carry the total: count separately.
  if (rows.length === 0 && input.offset > 0) {
    const counted = await db.execute<{ total: number }>(sql`
      select count(*)::int as total from ${products} p
      where p.status = 'published' and ${seller}
        and (${exact} or ${alternative} or ${fits} or ${words})
    `);
    total = Number(counted.rows[0]?.total ?? 0);
  }
  return { rows, total };
}

export async function findProductsByIds(ids: string[]): Promise<ProductRow[]> {
  if (ids.length === 0) return [];
  return db.select().from(products).where(inArray(products.id, ids));
}

/**
 * Brands starting with `prefix` (lower case, wildcards escaped): on live
 * products, or on this seller's own. One spelling per brand, A to Z.
 * Uses products_brand_lower_idx.
 */
export async function findBrandsStartingWith(sellerUserId: string, prefix: string, limit: number): Promise<string[]> {
  const rows = await db.execute<{ brand: string }>(sql`
    select min(brand) as brand from ${products}
    where lower(brand) like ${`${prefix}%`} and (status = 'published' or seller_user_id = ${sellerUserId})
    group by lower(brand)
    order by lower(brand)
    limit ${limit}
  `);
  return rows.rows.map((row) => String(row.brand));
}
