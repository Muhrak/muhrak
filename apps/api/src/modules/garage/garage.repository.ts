import { and, desc, eq, gt, ilike, inArray, lt, notInArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "../../db/client";
import { garagePostPhotos, garagePosts, garagePostSellerActivity, type GaragePostRow } from "../../db/schema";
import type { GaragePostStatus } from "../../schemas";

/** Repository layer: database queries only (the garage_posts, garage_post_photos and garage_post_seller_activity tables). No business rules. */

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(work);
}

export type NewPost = Omit<typeof garagePosts.$inferInsert, "id" | "number" | "status" | "closedAt" | "createdAt" | "updatedAt"> & { at: Date };

/** Insert a post. Undefined when the (buyer, post key) pair already exists (double submit). */
export async function insertPost(tx: Tx, values: NewPost): Promise<GaragePostRow | undefined> {
  const { at, ...fields } = values;
  const rows = await tx
    .insert(garagePosts)
    .values({ ...fields, createdAt: at, updatedAt: at })
    .onConflictDoNothing()
    .returning();
  return rows[0];
}

export async function insertPhotos(tx: Tx, postId: string, uploadIds: string[]): Promise<void> {
  if (uploadIds.length === 0) return;
  await tx.insert(garagePostPhotos).values(uploadIds.map((uploadId, position) => ({ postId, uploadId, position })));
}

export async function findPost(id: string): Promise<GaragePostRow | undefined> {
  const rows = await db.select().from(garagePosts).where(eq(garagePosts.id, id)).limit(1);
  return rows[0];
}

export async function findPosts(ids: string[]): Promise<GaragePostRow[]> {
  if (ids.length === 0) return [];
  return db.select().from(garagePosts).where(inArray(garagePosts.id, ids));
}

export async function findByPostKey(buyerUserId: string, postKey: string): Promise<GaragePostRow | undefined> {
  const rows = await db
    .select()
    .from(garagePosts)
    .where(and(eq(garagePosts.buyerUserId, buyerUserId), eq(garagePosts.postKey, postKey)))
    .limit(1);
  return rows[0];
}

/** Serialise one buyer's new posts until the transaction ends (so the open-post limit holds under parallel submits). */
export async function lockBuyer(tx: Tx, buyerUserId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`garage-post:${buyerUserId}`}))`);
}

/** Open posts of a buyer that have not run out yet (uses garage_posts_buyer_created_idx). */
export async function countOpenForBuyer(buyerUserId: string, now: Date, executor: Tx | typeof db = db): Promise<number> {
  const [row] = await executor
    .select({ count: sql<number>`count(*)::int` })
    .from(garagePosts)
    .where(and(eq(garagePosts.buyerUserId, buyerUserId), eq(garagePosts.status, "open"), gt(garagePosts.expiresAt, now)));
  return row?.count ?? 0;
}

/** Photo upload ids per post, in order. */
export async function listPhotos(postIds: string[]): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (postIds.length === 0) return result;
  const rows = await db
    .select({ postId: garagePostPhotos.postId, uploadId: garagePostPhotos.uploadId })
    .from(garagePostPhotos)
    .where(inArray(garagePostPhotos.postId, postIds))
    .orderBy(garagePostPhotos.postId, garagePostPhotos.position);
  for (const row of rows) result.set(row.postId, [...(result.get(row.postId) ?? []), row.uploadId]);
  return result;
}

export interface ListCursor {
  at: Date;
  id: string;
}

function before(cursor: ListCursor | null): SQL | undefined {
  if (!cursor) return undefined;
  return or(lt(garagePosts.createdAt, cursor.at), and(eq(garagePosts.createdAt, cursor.at), lt(garagePosts.id, cursor.id)));
}

/** The public board: open, unexpired posts, newest first, leaving out the given buyers (uses garage_posts_open_created_idx). */
export async function listOpen(input: { now: Date; excludeBuyerIds: string[]; cursor: ListCursor | null; limit: number }): Promise<GaragePostRow[]> {
  return db
    .select()
    .from(garagePosts)
    .where(
      and(
        eq(garagePosts.status, "open"),
        gt(garagePosts.expiresAt, input.now),
        input.excludeBuyerIds.length > 0 ? notInArray(garagePosts.buyerUserId, input.excludeBuyerIds) : undefined,
        before(input.cursor),
      ),
    )
    .orderBy(desc(garagePosts.createdAt), desc(garagePosts.id))
    .limit(input.limit);
}

/** One buyer's posts, every status, newest first (uses garage_posts_buyer_created_idx). */
export async function listForBuyer(input: { buyerUserId: string; cursor: ListCursor | null; limit: number }): Promise<GaragePostRow[]> {
  return db
    .select()
    .from(garagePosts)
    .where(and(eq(garagePosts.buyerUserId, input.buyerUserId), before(input.cursor)))
    .orderBy(desc(garagePosts.createdAt), desc(garagePosts.id))
    .limit(input.limit);
}

// ---------------------------------------------------------------- admin (2 Dec 2026)

/**
 * The admin list, newest first (uses garage_posts_created_idx; "open" uses
 * garage_posts_open_created_idx). `number`: one post number; `words`: the
 * part name contains this text (escaped, so % and _ match themselves).
 */
export async function listForAdmin(input: {
  view: "open" | "removed" | "all";
  number: number | null;
  words: string | null;
  now: Date;
  cursor: ListCursor | null;
  limit: number;
}): Promise<GaragePostRow[]> {
  const view =
    input.view === "open"
      ? and(eq(garagePosts.status, "open"), gt(garagePosts.expiresAt, input.now))
      : input.view === "removed"
        ? eq(garagePosts.status, "removed")
        : undefined;
  const words = input.words ? ilike(garagePosts.partName, `%${input.words.replace(/[\\%_]/g, (char) => `\\${char}`)}%`) : undefined;
  return db
    .select()
    .from(garagePosts)
    .where(and(view, input.number !== null ? eq(garagePosts.number, input.number) : undefined, words, before(input.cursor)))
    .orderBy(desc(garagePosts.createdAt), desc(garagePosts.id))
    .limit(input.limit);
}

/** An admin removes an open post, in the caller's transaction. Undefined when it is not open (already closed, removed). */
export async function removeAsAdmin(tx: Tx, input: { id: string; by: string; reason: string; at: Date }): Promise<GaragePostRow | undefined> {
  const rows = await tx
    .update(garagePosts)
    .set({ status: "removed", closedAt: input.at, removedReason: input.reason, removedBy: input.by, updatedAt: input.at })
    .where(and(eq(garagePosts.id, input.id), eq(garagePosts.status, "open")))
    .returning();
  return rows[0];
}

/**
 * Conditional status change: only the owner's post, only from the allowed
 * statuses, and (for an open post) only before it has run out. Undefined
 * when nothing matched (wrong owner, already changed, expired).
 */
export async function transition(input: {
  id: string;
  buyerUserId: string;
  from: GaragePostStatus[];
  to: GaragePostStatus;
  at: Date;
}): Promise<GaragePostRow | undefined> {
  const rows = await db
    .update(garagePosts)
    .set({ status: input.to, closedAt: input.to === "open" ? null : input.at, updatedAt: input.at })
    .where(
      and(
        eq(garagePosts.id, input.id),
        eq(garagePosts.buyerUserId, input.buyerUserId),
        inArray(garagePosts.status, input.from),
        gt(garagePosts.expiresAt, input.at),
      ),
    )
    .returning();
  return rows[0];
}

// ---------------------------------------------------------------- sellers' activity (12 Dec 2026)

/** A seller's first view of a post; later views change nothing. */
export async function insertSellerView(input: { postId: string; sellerUserId: string; at: Date }): Promise<void> {
  await db
    .insert(garagePostSellerActivity)
    .values({ postId: input.postId, sellerUserId: input.sellerUserId, viewedAt: input.at })
    .onConflictDoNothing();
}

/** A seller's first reply message on a post (counts as a view too); a later one keeps the first time. */
export async function upsertSellerReply(tx: Tx, input: { postId: string; sellerUserId: string; at: Date }): Promise<void> {
  await tx
    .insert(garagePostSellerActivity)
    .values({ postId: input.postId, sellerUserId: input.sellerUserId, viewedAt: input.at, repliedAt: input.at })
    .onConflictDoUpdate({
      target: [garagePostSellerActivity.postId, garagePostSellerActivity.sellerUserId],
      set: { repliedAt: sql`coalesce(${garagePostSellerActivity.repliedAt}, excluded.replied_at)` },
    });
}

/** Sellers who viewed, and who replied, per post (uses the (post_id, seller_user_id) primary key). */
export async function countSellerActivity(postIds: string[]): Promise<Map<string, { views: number; replies: number }>> {
  const result = new Map<string, { views: number; replies: number }>();
  if (postIds.length === 0) return result;
  const rows = await db
    .select({
      postId: garagePostSellerActivity.postId,
      views: sql<number>`count(*)::int`,
      replies: sql<number>`count(${garagePostSellerActivity.repliedAt})::int`,
    })
    .from(garagePostSellerActivity)
    .where(inArray(garagePostSellerActivity.postId, postIds))
    .groupBy(garagePostSellerActivity.postId);
  for (const row of rows) result.set(row.postId, { views: row.views, replies: row.replies });
  return result;
}
