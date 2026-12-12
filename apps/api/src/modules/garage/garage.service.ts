import {
  GARAGE_LIMITS,
  GARAGE_POST_DAYS,
  GCC_COUNTRY_NAMES,
  type BuyerGarageListResponse,
  type GaragePost,
  type GaragePostCard,
  type GaragePostCreateInput,
  type GaragePostStatus,
  type GarageListQuery,
  type GarageListResponse,
  type GccCountry,
  type AdminGarageListQuery,
  type AdminGarageListResponse,
  type AdminGaragePost,
  type AdminGaragePostSummary,
  type AdminRemoveGaragePostInput,
} from "../../schemas";
import type { GaragePostRow } from "../../db/schema";
import { badRequest, conflict, forbidden, notFound } from "../../shared/errors";
import { logger } from "../../shared/logger";
import { recordAudit } from "../audit";
import { confirmPassword, getSuspendedUserIds, getUsersByIds, isUserSuspended } from "../auth";
import { sendGarageRemovedEmail } from "../notification";
import { attachUploadsInTx, getDownloadLink } from "../upload";
import * as repo from "./garage.repository";

/**
 * Garage (developer request, 30 Nov 2026): buyers post parts they could not
 * find on Muhrak; anyone can browse the open posts on /garage.
 *
 * Rules:
 * - Buyer endpoints act only on the buyer's own posts; anyone else's post
 *   looks like one that does not exist (404).
 * - The public board and a public post show only open, unexpired posts of
 *   buyers who are not suspended, with the buyer's FIRST name and city only.
 * - The photos are the buyer's own ready part photos, attached in the same
 *   transaction as the post (all or nothing), never reused.
 * - The same post key returns the first post (double submit). At most
 *   GARAGE_LIMITS.maxOpenPerBuyer open posts per buyer.
 * - Status changes follow GARAGE_TRANSITIONS only, as conditional updates.
 * - Posts are never deleted.
 */

const EXPIRY_MS = GARAGE_POST_DAYS * 86_400_000;
const NOT_FOUND = "This post is not available. It may be closed or expired.";
/** How long a link to a post's photo works. Lists may be cached briefly, so well beyond that. */
export const GARAGE_PHOTO_LINK_SECONDS = 15 * 60;

/** The one place that says which status changes are allowed, and who may make them. */
export const GARAGE_TRANSITIONS = {
  close: { by: "buyer", from: ["open"], to: "closed" },
  /** An admin takes a post down (2 Dec 2026): spam, scams, abuse. Audited; the buyer is emailed the reason. */
  remove: { by: "admin", from: ["open"], to: "removed" },
  /** Counted on read (effective()): an open post past expires_at is expired. */
  expire: { by: "system", from: ["open"], to: "expired" },
} as const satisfies Record<string, { by: "buyer" | "admin" | "system"; from: readonly GaragePostStatus[]; to: GaragePostStatus }>;

// ---------------------------------------------------------------- mapping

function effective(row: GaragePostRow, now: Date): { status: GaragePostStatus; closedAt: Date | null } {
  if (row.status === "open" && row.expiresAt.getTime() <= now.getTime()) return { status: "expired", closedAt: row.expiresAt };
  return { status: row.status, closedAt: row.closedAt };
}

export function reference(number: number): string {
  return `GP-${number}`;
}

/** "Basil Al Harthy" -> "Basil". Never more than the first word. */
export function firstName(fullName: string | undefined): string {
  return fullName?.trim().split(/\s+/)[0]?.slice(0, 40) || "Buyer";
}

async function link(uploadId: string, now: Date): Promise<string | null> {
  try {
    return (await getDownloadLink(uploadId, GARAGE_PHOTO_LINK_SECONDS, now)).url;
  } catch (error) {
    logger.warn({ uploadId, err: { message: (error as Error).message } }, "Could not link a garage photo");
    return null;
  }
}

/** Cards for rows the caller may already see. Links only the first photo of each. */
async function toCards(rows: GaragePostRow[], now: Date): Promise<GaragePostCard[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const [photos, users, activity] = await Promise.all([repo.listPhotos(ids), getUsersByIds(rows.map((row) => row.buyerUserId)), repo.countSellerActivity(ids)]);
  const names = new Map(users.map((user) => [user.id, user.fullName]));
  return Promise.all(
    rows.map(async (row) => {
      const state = effective(row, now);
      const uploads = photos.get(row.id) ?? [];
      return {
        id: row.id,
        reference: reference(row.number),
        status: state.status,
        caption: row.caption,
        partName: row.partName,
        partNumber: row.partNumber,
        fitment: row.fitment,
        quantity: row.quantity,
        condition: row.condition,
        neededBy: row.neededBy,
        deliveryCity: row.deliveryCity,
        deliveryCountryName: GCC_COUNTRY_NAMES[row.deliveryCountry as GccCountry] ?? row.deliveryCountry,
        buyerFirstName: firstName(names.get(row.buyerUserId)),
        photoUrl: uploads[0] ? await link(uploads[0], now) : null,
        photoCount: uploads.length,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        closedAt: state.closedAt?.toISOString() ?? null,
        sellerViewCount: activity.get(row.id)?.views ?? 0,
        replyCount: activity.get(row.id)?.replies ?? 0,
      };
    }),
  );
}

/** A single post the caller may see, with every photo linked. */
async function toPost(row: GaragePostRow, now: Date): Promise<GaragePost> {
  const [card] = await toCards([row], now);
  if (!card) throw new Error("Garage mapping failed");
  const uploads = (await repo.listPhotos([row.id])).get(row.id) ?? [];
  const urls = (await Promise.all(uploads.map((uploadId) => link(uploadId, now)))).filter((url): url is string => url !== null);
  return { ...card, note: row.note, photoUrls: urls };
}

// ---------------------------------------------------------------- public

/** The board: open posts, newest first. Suspended buyers' posts are left out. */
export async function listOpenPosts(query: GarageListQuery, now = new Date()): Promise<GarageListResponse> {
  const suspended = [...(await getSuspendedUserIds())];
  const rows = await repo.listOpen({ now, excludeBuyerIds: suspended, cursor: decodeCursor(query.cursor), limit: query.limit + 1 });
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return { items: await toCards(page, now), nextCursor: rows.length > query.limit && last ? encodeCursor(last) : null };
}

/** One post for anyone: only while it is open and its buyer is not suspended. */
export async function getOpenPost(id: string, now = new Date()): Promise<GaragePost> {
  const row = await repo.findPost(id);
  if (!row || effective(row, now).status !== "open" || (await isUserSuspended(row.buyerUserId))) throw notFound(NOT_FOUND);
  return toPost(row, now);
}

// ---------------------------------------------------------------- sellers' activity (12 Dec 2026)

/**
 * A signed-in seller opened a post (the seller Garage's post page): counted
 * once per seller. Only an open post of a buyer who is not suspended, as on
 * the board; anything else is "not found" and records nothing.
 */
export async function recordSellerView(sellerUserId: string, id: string, now = new Date()): Promise<void> {
  const row = await repo.findPost(id);
  if (!row || effective(row, now).status !== "open" || (await isUserSuspended(row.buyerUserId))) throw notFound(NOT_FOUND);
  await repo.insertSellerView({ postId: id, sellerUserId, at: now });
}

/**
 * The rfq module, inside its own transaction, when a seller sends their first
 * message on a Garage reply: the post counts one more reply (once per seller).
 */
export async function recordGarageReply(tx: repo.Tx, input: { postId: string; sellerUserId: string; at: Date }): Promise<void> {
  await repo.upsertSellerReply(tx, input);
}

// ---------------------------------------------------------------- buyer

export async function createPost(buyerUserId: string, input: GaragePostCreateInput, now = new Date()): Promise<{ post: GaragePost; created: boolean }> {
  // Same form sent again (double click, retry after a lost answer): the first post.
  const repeat = await repo.findByPostKey(buyerUserId, input.postKey);
  if (repeat) return { post: await toPost(repeat, now), created: false };

  if ((await repo.countOpenForBuyer(buyerUserId, now)) >= GARAGE_LIMITS.maxOpenPerBuyer) {
    throw forbidden(`You have ${GARAGE_LIMITS.maxOpenPerBuyer} open posts. Close one you no longer need before posting another.`);
  }

  const row = await repo.inTransaction(async (tx) => {
    // Checked again under a per-buyer lock: two posts sent at the same moment cannot pass the limit together.
    await repo.lockBuyer(tx, buyerUserId);
    if ((await repo.countOpenForBuyer(buyerUserId, now, tx)) >= GARAGE_LIMITS.maxOpenPerBuyer) {
      throw forbidden(`You have ${GARAGE_LIMITS.maxOpenPerBuyer} open posts. Close one you no longer need before posting another.`);
    }
    const created = await repo.insertPost(tx, {
      buyerUserId,
      postKey: input.postKey,
      caption: input.caption,
      partName: input.partName,
      partNumber: input.partNumber,
      fitment: input.fitment,
      quantity: input.quantity,
      condition: input.condition,
      neededBy: input.neededBy,
      deliveryCountry: input.deliveryCountry,
      deliveryCity: input.deliveryCity,
      note: input.note,
      expiresAt: new Date(now.getTime() + EXPIRY_MS),
      at: now,
    });
    if (!created) return undefined;
    // The buyer's own checked part photos, each usable once; any problem rolls the post back.
    await attachUploadsInTx(tx, buyerUserId, input.photoUploadIds, "part_photo", now);
    await repo.insertPhotos(tx, created.id, input.photoUploadIds);
    return created;
  });

  if (!row) {
    // Lost a race with the same post key.
    const raced = await repo.findByPostKey(buyerUserId, input.postKey);
    if (raced) return { post: await toPost(raced, now), created: false };
    throw conflict("This post was just sent. Reload the page to see it.");
  }
  logger.info({ postId: row.id }, "Garage post created");
  return { post: await toPost(row, now), created: true };
}

async function ownPost(buyerUserId: string, id: string): Promise<GaragePostRow> {
  const row = await repo.findPost(id);
  if (!row || row.buyerUserId !== buyerUserId) throw notFound(NOT_FOUND);
  return row;
}

export async function getBuyerPost(buyerUserId: string, id: string, now = new Date()): Promise<GaragePost> {
  return toPost(await ownPost(buyerUserId, id), now);
}

export async function listBuyerPosts(buyerUserId: string, query: GarageListQuery, now = new Date()): Promise<BuyerGarageListResponse> {
  const [rows, openCount] = await Promise.all([
    repo.listForBuyer({ buyerUserId, cursor: decodeCursor(query.cursor), limit: query.limit + 1 }),
    repo.countOpenForBuyer(buyerUserId, now),
  ]);
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return { items: await toCards(page, now), nextCursor: rows.length > query.limit && last ? encodeCursor(last) : null, openCount };
}

export async function closePost(buyerUserId: string, id: string, now = new Date()): Promise<GaragePost> {
  const current = await ownPost(buyerUserId, id);
  const t = GARAGE_TRANSITIONS.close;
  const row = await repo.transition({ id, buyerUserId, from: [...t.from], to: t.to, at: now });
  if (!row) {
    const state = effective(current, now).status;
    if (state === "open") throw conflict("This post was just changed. Reload to see its current state.");
    throw conflict(`This post is already ${state === "removed" ? "removed" : state}.`);
  }
  return toPost(row, now);
}

// ---------------------------------------------------------------- for the rfq module (seller replies)

/**
 * What a seller's "I have this part" reply needs: an OPEN, unexpired post
 * whose buyer is not suspended. Undefined otherwise (looks like it does not exist).
 */
export async function getPostForReply(id: string, now = new Date()): Promise<
  | {
      id: string;
      reference: string;
      buyerUserId: string;
      partName: string;
      partNumber: string | null;
      fitment: string | null;
      quantity: number;
      neededBy: GaragePostRow["neededBy"];
      deliveryCountry: GccCountry;
      deliveryCity: string;
      note: string | null;
      photoUploadIds: string[];
    }
  | undefined
> {
  const row = await repo.findPost(id);
  if (!row || effective(row, now).status !== "open" || (await isUserSuspended(row.buyerUserId))) return undefined;
  const photos = (await repo.listPhotos([row.id])).get(row.id) ?? [];
  return {
    id: row.id,
    reference: reference(row.number),
    buyerUserId: row.buyerUserId,
    partName: row.partName,
    partNumber: row.partNumber,
    fitment: row.fitment,
    quantity: row.quantity,
    neededBy: row.neededBy,
    deliveryCountry: row.deliveryCountry as GccCountry,
    deliveryCity: row.deliveryCity,
    note: row.note,
    photoUploadIds: photos,
  };
}

/** Post references ("GP-1001") by id, for requests that came from the Garage. */
export async function getPostReferences(ids: string[]): Promise<Map<string, string>> {
  const rows = await repo.findPosts([...new Set(ids)]);
  return new Map(rows.map((row) => [row.id, reference(row.number)]));
}

// ---------------------------------------------------------------- admin (2 Dec 2026, Day 15)

/** The admin acting (for the audit log). */
export interface AdminActor {
  userId: string;
  ip: string | null;
}

const ADMIN_NOT_FOUND = "Post not found";

async function toAdminSummaries(rows: GaragePostRow[], now: Date): Promise<AdminGaragePostSummary[]> {
  if (rows.length === 0) return [];
  const [photos, users] = await Promise.all([repo.listPhotos(rows.map((row) => row.id)), getUsersByIds([...new Set(rows.map((row) => row.buyerUserId))])]);
  const names = new Map(users.map((user) => [user.id, user.fullName]));
  return Promise.all(
    rows.map(async (row) => {
      const first = photos.get(row.id)?.[0];
      return {
        id: row.id,
        reference: reference(row.number),
        status: effective(row, now).status,
        partName: row.partName,
        partNumber: row.partNumber,
        quantity: row.quantity,
        deliveryCity: row.deliveryCity,
        deliveryCountryName: GCC_COUNTRY_NAMES[row.deliveryCountry as GccCountry] ?? row.deliveryCountry,
        buyer: { id: row.buyerUserId, name: names.get(row.buyerUserId) ?? "Buyer" },
        photoUrl: first ? await link(first, now) : null,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
      };
    }),
  );
}

/** Every post for the admin (any status, any buyer), newest first. */
export async function listPostsForAdmin(query: AdminGarageListQuery, now = new Date()): Promise<AdminGarageListResponse> {
  const numberMatch = query.q ? /^(?:gp-?)?(\d{1,9})$/i.exec(query.q) : null;
  const rows = await repo.listForAdmin({
    view: query.view,
    number: numberMatch ? Number(numberMatch[1]) : null,
    words: query.q && !numberMatch ? query.q : null,
    now,
    cursor: decodeCursor(query.cursor),
    limit: query.limit + 1,
  });
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return { items: await toAdminSummaries(page, now), nextCursor: rows.length > query.limit && last ? encodeCursor(last) : null };
}

/** One post with everything an admin needs to judge it: every photo, the note, the buyer (name and email). */
export async function getPostForAdmin(id: string, now = new Date()): Promise<AdminGaragePost> {
  const row = await repo.findPost(id);
  if (!row) throw notFound(ADMIN_NOT_FOUND);
  const [summary] = await toAdminSummaries([row], now);
  if (!summary) throw new Error("Garage admin mapping failed");
  const uploads = (await repo.listPhotos([row.id])).get(row.id) ?? [];
  const people = await getUsersByIds([row.buyerUserId, ...(row.removedBy ? [row.removedBy] : [])]);
  const buyer = people.find((user) => user.id === row.buyerUserId);
  const remover = row.removedBy ? people.find((user) => user.id === row.removedBy) : undefined;
  return {
    ...summary,
    fitment: row.fitment,
    condition: row.condition,
    neededBy: row.neededBy,
    caption: row.caption,
    note: row.note,
    buyer: { id: row.buyerUserId, name: buyer?.fullName ?? "Buyer", email: buyer?.email ?? "" },
    photoUrls: (await Promise.all(uploads.map((uploadId) => link(uploadId, now)))).filter((url): url is string => url !== null),
    closedAt: effective(row, now).closedAt?.toISOString() ?? null,
    removal:
      row.status === "removed" && row.removedReason && row.closedAt
        ? { reason: row.removedReason, by: remover?.fullName ?? "Admin", at: row.closedAt.toISOString() }
        : null,
  };
}

/**
 * Remove a post (admin; password asked again). In one transaction: the post
 * leaves the board at once (sellers can no longer reply or send a drafted
 * reply), the audit row is written and the buyer is emailed the reason.
 * Only an open post; the post itself is kept.
 */
export async function removePostForAdmin(actor: AdminActor, id: string, input: AdminRemoveGaragePostInput, now = new Date()): Promise<AdminGaragePost> {
  await confirmPassword(actor.userId, input.password, "admin");
  const current = await repo.findPost(id);
  if (!current) throw notFound(ADMIN_NOT_FOUND);
  const [buyer] = await getUsersByIds([current.buyerUserId]);
  const removed = await repo.inTransaction(async (tx) => {
    const row = await repo.removeAsAdmin(tx, { id, by: actor.userId, reason: input.reason, at: now });
    if (!row) return undefined;
    await recordAudit(
      { actorUserId: actor.userId, action: "garage.post_removed", entityType: "garage_post", entityId: id, details: { reason: input.reason, reference: reference(row.number) }, ip: actor.ip },
      tx,
    );
    if (buyer) {
      await sendGarageRemovedEmail({ to: buyer.email, fullName: buyer.fullName, postReference: reference(row.number), partName: row.partName, reason: input.reason, postId: id }, tx);
    }
    return row;
  });
  if (!removed) {
    throw conflict(current.status === "removed" ? "This post was already removed." : "Only an open post can be removed. This one is already closed.");
  }
  logger.warn({ garagePostId: id, adminId: actor.userId }, "Garage post removed by an admin");
  return getPostForAdmin(id, now);
}

// ---------------------------------------------------------------- helpers

function encodeCursor(row: GaragePostRow): string {
  return Buffer.from(JSON.stringify([row.createdAt.toISOString(), row.id])).toString("base64url");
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
