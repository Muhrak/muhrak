import { randomUUID } from "node:crypto";
import {
  CHAT_QUEUE,
  GARAGE_MAX_REPLIES,
  GCC_COUNTRY_NAMES,
  RFQ_EXPIRY_DAYS,
  RFQ_LIMITS,
  RFQ_NEEDED_BY_LABELS,
  UNIT_LABELS,
  type BuyerRfq,
  type BuyerRfqListResponse,
  type GccCountry,
  type RfqCreateInput,
  type RfqListQuery,
  type RfqStatus,
  type SellerRfq,
  type SellerRfqListResponse,
} from "../../schemas";
import type { RfqRow } from "../../db/schema";
import { badRequest, conflict, forbidden, notFound } from "../../shared/errors";
import { enqueueJob, wakeWorker } from "../../shared/jobs";
import { logger } from "../../shared/logger";
import { getIdentificationPhotoUploads } from "../ai";
import { getSellerKinds, getUsersByIds, isManagedSeller, isManufacturer } from "../auth";
import { getLiveProductForRfq, getProductSnapshots } from "../catalog";
import { getPostForReply, getPostReferences, recordGarageReply } from "../garage";
import { sendGarageReplyEmail, sendNewRfqEmail } from "../notification";
import { getSellerCompanies, isSellerVerified } from "../seller";
import { getDownloadLink } from "../upload";
import * as repo from "./rfq.repository";

/**
 * Quote requests (Day 9). One buyer asks one seller about one live product
 * (developer decision, 15 Nov 2026).
 *
 * Rules:
 * - Buyer endpoints act only on the buyer's own requests, seller endpoints
 *   only on the seller's; anyone else's request looks like one that does
 *   not exist (404).
 * - The seller, product and unit come from the LIVE product of a VERIFIED
 *   seller on the server; the client only names the product.
 * - The same request key returns the first request (double submit). A buyer
 *   has at most one open request per product, and RFQ_LIMITS.maxOpenPerBuyer
 *   open requests in all.
 * - Status changes follow RFQ_TRANSITIONS only, as conditional updates, and
 *   never after the request has expired.
 * - The seller's email is queued in the same transaction as the request.
 * - Requests are never deleted.
 */

const EXPIRY_MS = RFQ_EXPIRY_DAYS * 86_400_000;
const NOT_FOUND = "Quote request not found";
const PRODUCT_GONE = "This part is no longer listed. Search again to find it from another seller.";

/** The one place that says which status changes are allowed, and who may make them. */
export const RFQ_TRANSITIONS = {
  /**
   * Day 11: the seller sends a quotation (quotation module, in the same
   * transaction). From "quoted" too: a revised quotation keeps it quoted.
   * An open request must not have expired; a quoted one has had its answer.
   */
  quote: { by: "seller", from: ["open", "quoted"], to: "quoted" },
  decline: { by: "seller", from: ["open"], to: "declined" },
  cancel: { by: "buyer", from: ["open"], to: "cancelled" },
  /** The expiry sweep (rfq.repository expireDue applies exactly this). */
  expire: { by: "system", from: ["open"], to: "expired" },
} as const satisfies Record<string, { by: "buyer" | "seller" | "system"; from: readonly RfqStatus[]; to: RfqStatus }>;

// ---------------------------------------------------------------- mapping

/** An open request past its time counts as expired even before the sweep has run. */
function effective(row: RfqRow, now: Date): { status: RfqStatus; closedAt: Date | null } {
  if (row.status === "open" && row.expiresAt.getTime() <= now.getTime()) return { status: "expired", closedAt: row.expiresAt };
  return { status: row.status, closedAt: row.closedAt };
}

export function reference(number: number): string {
  return `RQ-${number}`;
}

async function baseFields(rows: RfqRow[], now: Date) {
  const productIds = rows.flatMap((row) => (row.productId ? [row.productId] : []));
  const postIds = rows.flatMap((row) => (row.garagePostId ? [row.garagePostId] : []));
  const [products, posts] = await Promise.all([
    productIds.length > 0 ? getProductSnapshots(productIds) : new Map<string, { name: string; photoUrl: string | null }>(),
    postIds.length > 0 ? getPostReferences(postIds) : new Map<string, string>(),
  ]);
  return (row: RfqRow) => {
    const state = effective(row, now);
    const product = row.productId ? products.get(row.productId) : undefined;
    return {
      id: row.id,
      reference: reference(row.number),
      status: state.status,
      partName: row.partName,
      partNumber: row.partNumber,
      fitment: row.fitment,
      quantity: row.quantity,
      unit: row.unit,
      neededBy: row.neededBy,
      deliveryCity: row.deliveryCity,
      deliveryCountryName: GCC_COUNTRY_NAMES[row.deliveryCountry as GccCountry] ?? row.deliveryCountry,
      note: row.note,
      declineReason: row.declineReason,
      hasBuyerPhoto: row.buyerPhotoUploadId !== null,
      buyerPhotoUrl: null as string | null,
      buyerPhotoUrls: [] as string[],
      product: row.productId ? { id: row.productId, name: product?.name ?? row.partName, photoUrl: product?.photoUrl ?? null } : null,
      garagePost: row.garagePostId ? { id: row.garagePostId, reference: posts.get(row.garagePostId) ?? "Garage post" } : null,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      closedAt: state.closedAt?.toISOString() ?? null,
    };
  };
}

async function toBuyerRfqs(rows: RfqRow[], now: Date): Promise<BuyerRfq[]> {
  const sellerIds = rows.map((row) => row.sellerUserId);
  const [base, companies, kinds] = await Promise.all([baseFields(rows, now), getSellerCompanies(sellerIds), getSellerKinds(sellerIds)]);
  return rows.map((row) => {
    const company = companies.get(row.sellerUserId);
    return {
      ...base(row),
      seller: {
        id: row.sellerUserId,
        companyName: company?.companyName ?? "Seller",
        city: company?.city ?? "",
        countryName: company ? GCC_COUNTRY_NAMES[company.country] : "",
        isManufacturer: kinds.get(row.sellerUserId) === "manufacturer",
      },
    };
  });
}

async function toSellerRfqs(rows: RfqRow[], now: Date): Promise<SellerRfq[]> {
  const [base, users] = await Promise.all([baseFields(rows, now), getUsersByIds(rows.map((row) => row.buyerUserId))]);
  const names = new Map(users.map((user) => [user.id, user.fullName]));
  return rows.map((row) => ({
    ...base(row),
    // The buyer's name only: never their email or phone.
    buyer: { name: names.get(row.buyerUserId) ?? "Buyer" },
    seen: row.sellerSeenAt !== null,
    awaitingIntro: row.garagePostId !== null && row.sellerIntroAt === null,
  }));
}

async function one<T>(mapped: Promise<T[]>): Promise<T> {
  const [item] = await mapped;
  if (!item) throw new Error("RFQ mapping failed");
  return item;
}

// ---------------------------------------------------------------- buyer

export async function createRfq(buyerUserId: string, input: RfqCreateInput, now = new Date()): Promise<{ rfq: BuyerRfq; created: boolean }> {
  // Same form sent again (double click, retry after a lost answer): the first request.
  const repeat = await repo.findByRequestKey(buyerUserId, input.requestKey);
  if (repeat) return { rfq: await sameRequest(repeat, input, now), created: false };

  const product = await getLiveProductForRfq(input.productId);
  if (!product || product.sellerUserId === buyerUserId) throw notFound(PRODUCT_GONE);
  if (!(await isSellerVerified(product.sellerUserId))) throw notFound(PRODUCT_GONE);
  // A Muhrak-managed manufacturer (11 Dec 2026) has no account to answer: buyers use its website or phone.
  if (await isManagedSeller(product.sellerUserId)) {
    throw forbidden("This manufacturer is listed by Muhrak and cannot get inquiries here. Contact them through their website or phone.");
  }
  // The seller's minimum order quantity (8 Dec 2026), checked here, not only in the form.
  if (input.quantity < product.minOrderQuantity) {
    throw badRequest(`The minimum order for this product is ${product.minOrderQuantity}.`, [
      { path: "quantity", message: `At least ${product.minOrderQuantity}` },
    ]);
  }

  if ((await repo.countOpenForBuyer(buyerUserId, now)) >= RFQ_LIMITS.maxOpenPerBuyer) {
    throw forbidden(`You have ${RFQ_LIMITS.maxOpenPerBuyer} open quote requests. Wait for replies or cancel some before sending more.`);
  }

  // The buyer's photos (up to 4): only from their OWN finished photo search (checked by the AI module).
  const buyerPhotos = input.identificationId ? await getIdentificationPhotoUploads(buyerUserId, input.identificationId) : [];
  const buyerPhotoUploadId = buyerPhotos[0] ?? null;

  const users = await getUsersByIds([product.sellerUserId, buyerUserId]);
  const seller = users.find((user) => user.id === product.sellerUserId && user.role === "seller");
  const buyer = users.find((user) => user.id === buyerUserId && user.role === "buyer");
  if (!seller || !buyer) throw notFound(PRODUCT_GONE);

  const row = await repo.inTransaction(async (tx) => {
    await repo.expireStaleForProduct(tx, { buyerUserId, productId: product.id, at: now });
    const created = await repo.insertRfq(tx, {
      buyerUserId,
      sellerUserId: product.sellerUserId,
      productId: product.id,
      requestKey: input.requestKey,
      partName: input.partName,
      partNumber: input.partNumber,
      fitment: input.fitment,
      quantity: input.quantity,
      unit: product.unit,
      neededBy: input.neededBy,
      deliveryCountry: input.deliveryCountry,
      deliveryCity: input.deliveryCity,
      note: input.note,
      buyerPhotoUploadId,
      expiresAt: new Date(now.getTime() + EXPIRY_MS),
      at: now,
    });
    if (!created) return undefined;
    await repo.insertMoreBuyerPhotos(tx, created.id, buyerPhotos.slice(1));
    const unit = UNIT_LABELS[created.unit];
    await sendNewRfqEmail(
      {
        to: seller.email,
        fullName: seller.fullName,
        reference: reference(created.number),
        buyerName: buyer.fullName,
        partName: created.partName,
        partNumber: created.partNumber,
        quantity: `${created.quantity} ${created.quantity === 1 ? unit.one : unit.many}`,
        neededBy: RFQ_NEEDED_BY_LABELS[created.neededBy],
        deliverTo: `${created.deliveryCity}, ${GCC_COUNTRY_NAMES[input.deliveryCountry]}`,
        rfqId: created.id,
        inquiry: seller.sellerKind === "manufacturer",
      },
      tx,
    );
    // The buyer–seller chat (Day 10) is opened by a background job, queued with the request.
    await enqueueJob(CHAT_QUEUE, "open-rfq-chat", { rfqId: created.id }, { dedupeKey: `chat-open-${created.id}`, maxAttempts: 8, tx });
    return created;
  });

  if (!row) {
    // Lost a race with the same request key, or an open request for this product exists.
    const raced = await repo.findByRequestKey(buyerUserId, input.requestKey);
    if (raced) return { rfq: await sameRequest(raced, input, now), created: false };
    throw conflict("You already have an open request for this part with this seller. Find it in Inquiries & RFQs.");
  }
  wakeWorker();
  logger.info({ rfqId: row.id }, "Quote request created");
  return { rfq: await one(toBuyerRfqs([row], now)), created: true };
}

/** A request key reused for a different product is a client bug or tampering, not a repeat. */
async function sameRequest(row: RfqRow, input: RfqCreateInput, now: Date): Promise<BuyerRfq> {
  if (row.productId !== input.productId) throw badRequest("This form was already used for another request. Reload the page and try again.");
  return one(toBuyerRfqs([row], now));
}

async function ownAsBuyer(buyerUserId: string, id: string): Promise<RfqRow> {
  const row = await repo.findRfq(id);
  // A Garage reply the seller has not sent yet is the seller's draft: not there for the buyer.
  if (!row || row.buyerUserId !== buyerUserId || (row.garagePostId && !row.sellerIntroAt)) throw notFound(NOT_FOUND);
  return row;
}

async function ownAsSeller(sellerUserId: string, id: string): Promise<RfqRow> {
  const row = await repo.findRfq(id);
  if (!row || row.sellerUserId !== sellerUserId) throw notFound(NOT_FOUND);
  return row;
}

/** How long a link to the buyer's photo works. */
export const BUYER_PHOTO_LINK_SECONDS = 10 * 60;

/** A single request, AFTER its owner was checked: add short-lived links to the buyer's photos (up to 4). */
async function withPhotoLink<T extends { buyerPhotoUrl: string | null; buyerPhotoUrls: string[] }>(row: RfqRow, rfq: T, now: Date): Promise<T> {
  if (!row.buyerPhotoUploadId) return rfq;
  try {
    const uploads = [row.buyerPhotoUploadId, ...(await repo.listMoreBuyerPhotos(row.id))];
    const links = await Promise.all(uploads.map((uploadId) => getDownloadLink(uploadId, BUYER_PHOTO_LINK_SECONDS, now)));
    return { ...rfq, buyerPhotoUrl: links[0]?.url ?? null, buyerPhotoUrls: links.map((link) => link.url) };
  } catch (error) {
    // The request still shows without its photos.
    logger.warn({ rfqId: row.id, err: { message: (error as Error).message } }, "Could not link the buyer's photos");
    return rfq;
  }
}

export async function getBuyerRfq(buyerUserId: string, id: string, now = new Date()): Promise<BuyerRfq> {
  const row = await ownAsBuyer(buyerUserId, id);
  return withPhotoLink(row, await one(toBuyerRfqs([row], now)), now);
}

export async function cancelRfq(buyerUserId: string, id: string, now = new Date()): Promise<BuyerRfq> {
  const current = await ownAsBuyer(buyerUserId, id);
  const t = RFQ_TRANSITIONS.cancel;
  const row = await repo.transition({ id, owner: { buyerUserId }, from: [...t.from], to: t.to, at: now });
  if (!row) throw notAllowed(current, now, "cancelled");
  return one(toBuyerRfqs([row], now));
}

export async function listBuyerRfqs(buyerUserId: string, query: RfqListQuery, now = new Date()): Promise<BuyerRfqListResponse> {
  const rows = await repo.listRfqs({ side: "buyer", userId: buyerUserId, filter: query.filter, cursor: decodeCursor(query.cursor), limit: query.limit + 1 });
  const page = rows.slice(0, query.limit);
  const [items, counts] = await Promise.all([toBuyerRfqs(page, now), repo.countRfqs("buyer", buyerUserId)]);
  const { unseen: _unseen, ...tabs } = counts;
  const last = page.at(-1);
  return { items, nextCursor: rows.length > query.limit && last ? encodeCursor(last) : null, counts: tabs };
}

// ---------------------------------------------------------------- seller

/** Opening a request marks it seen (once). */
export async function getSellerRfq(sellerUserId: string, id: string, now = new Date()): Promise<SellerRfq> {
  const row = await ownAsSeller(sellerUserId, id);
  const seen = row.sellerSeenAt ? row : ((await repo.markSeen(id, sellerUserId, now)) ?? row);
  return withPhotoLink(seen, await one(toSellerRfqs([seen], now)), now);
}

export async function declineRfq(sellerUserId: string, id: string, reason: string | null, now = new Date()): Promise<SellerRfq> {
  const current = await ownAsSeller(sellerUserId, id);
  const t = RFQ_TRANSITIONS.decline;
  const row = await repo.transition({ id, owner: { sellerUserId }, from: [...t.from], to: t.to, at: now, declineReason: reason });
  if (!row) throw notAllowed(current, now, "declined");
  return one(toSellerRfqs([row], now));
}

export async function listSellerRfqs(sellerUserId: string, query: RfqListQuery, now = new Date()): Promise<SellerRfqListResponse> {
  const rows = await repo.listRfqs({ side: "seller", userId: sellerUserId, filter: query.filter, cursor: decodeCursor(query.cursor), limit: query.limit + 1 });
  const page = rows.slice(0, query.limit);
  const [items, counts] = await Promise.all([toSellerRfqs(page, now), repo.countRfqs("seller", sellerUserId)]);
  const { unseen, ...tabs } = counts;
  const last = page.at(-1);
  return { items, nextCursor: rows.length > query.limit && last ? encodeCursor(last) : null, counts: tabs, unseen };
}

/**
 * Garage (30 Nov 2026): a seller replies "I have this part" to a buyer's open
 * post. This makes a normal quote request between that buyer and seller (for
 * the post instead of a product), so chat, quotation and order work as usual.
 *
 * Since 2 Dec 2026 (developer request) the reply starts as the SELLER's
 * draft: the buyer cannot see it, no chat is opened and nobody is emailed
 * until the seller sends their first message (`sendGarageIntro`). The card
 * then appears in chat as sent by the seller, never as if the buyer sent it.
 *
 * - Verified sellers only; the post must be open and its buyer not suspended.
 * - One reply per seller and post: replying again returns the first one.
 * - At most GARAGE_MAX_REPLIES replies per post (counted under a per-post lock).
 * - The details come from the post on the server, never from the seller.
 */
export async function replyToGaragePost(sellerUserId: string, postId: string, now = new Date()): Promise<{ rfq: SellerRfq; created: boolean }> {
  // A Garage reply leads to a quotation and an order: parts sellers only (6 Dec 2026).
  if (await isManufacturer(sellerUserId)) throw forbidden("Garage replies are for parts sellers. Manufacturers reach buyers through their catalogue.");
  if (!(await isSellerVerified(sellerUserId))) {
    throw forbidden("Only verified sellers can reply to Garage posts. Finish your verification in the Seller Centre first.");
  }
  const repeat = await repo.findGarageReply(postId, sellerUserId);
  if (repeat) return { rfq: await withPhotoLink(repeat, await one(toSellerRfqs([repeat], now)), now), created: false };

  const post = await getPostForReply(postId, now);
  if (!post) throw notFound("This post is not available. It may be closed or expired.");
  const [buyer] = (await getUsersByIds([post.buyerUserId])).filter((user) => user.role === "buyer");
  if (!buyer) throw notFound("This post is not available. It may be closed or expired.");

  const row = await repo.inTransaction(async (tx) => {
    await repo.lockGaragePost(tx, post.id);
    if ((await repo.countGarageReplies(tx, post.id)) >= GARAGE_MAX_REPLIES) {
      throw conflict(`${GARAGE_MAX_REPLIES} sellers have already replied to this post, so it takes no more replies.`);
    }
    const created = await repo.insertRfq(tx, {
      buyerUserId: post.buyerUserId,
      sellerUserId,
      productId: null,
      garagePostId: post.id,
      // Made here: the buyer did not send a form. Unique with the buyer, like every request key.
      requestKey: randomUUID(),
      partName: post.partName,
      partNumber: post.partNumber,
      fitment: post.fitment,
      quantity: post.quantity,
      unit: "piece",
      neededBy: post.neededBy,
      deliveryCountry: post.deliveryCountry,
      deliveryCity: post.deliveryCity,
      note: post.note,
      buyerPhotoUploadId: post.photoUploadIds[0] ?? null,
      // The seller started it, so it is not "new" in their inbox.
      sellerSeenAt: now,
      expiresAt: new Date(now.getTime() + EXPIRY_MS),
      at: now,
    });
    if (!created) return undefined;
    await repo.insertMoreBuyerPhotos(tx, created.id, post.photoUploadIds.slice(1));
    return created;
  });

  if (!row) {
    // The same seller clicked twice at the same moment: the first reply won.
    const raced = await repo.findGarageReply(post.id, sellerUserId);
    if (raced) return { rfq: await one(toSellerRfqs([raced], now)), created: false };
    throw conflict("This reply was just made. Open your messages to see it.");
  }
  logger.info({ rfqId: row.id, garagePostId: post.id }, "Garage reply drafted");
  return { rfq: await withPhotoLink(row, await one(toSellerRfqs([row], now)), now), created: true };
}

/**
 * The seller sends their first message on a Garage reply (2 Dec 2026). In
 * one transaction: the message is stored (once: a repeat returns the request
 * as it is), the chat is queued to open with the post's card and this
 * message, both from the seller, and the buyer is emailed. Only the seller's
 * own reply, while the request is open and the post is still open.
 */
export async function sendGarageIntro(sellerUserId: string, id: string, message: string, now = new Date()): Promise<SellerRfq> {
  const current = await ownAsSeller(sellerUserId, id);
  if (!current.garagePostId) throw notFound(NOT_FOUND);
  if (current.sellerIntroAt) return one(toSellerRfqs([current], now));
  if (effective(current, now).status !== "open") throw notAllowed(current, now, "answered");

  const closedPost = "The buyer closed this post, or it expired, so it takes no more replies.";
  const post = await getPostForReply(current.garagePostId, now);
  if (!post) throw conflict(closedPost);
  const [users, companies] = await Promise.all([getUsersByIds([current.buyerUserId, sellerUserId]), getSellerCompanies([sellerUserId])]);
  const buyer = users.find((user) => user.id === current.buyerUserId && user.role === "buyer");
  const seller = users.find((user) => user.id === sellerUserId && user.role === "seller");
  if (!buyer || !seller) throw conflict(closedPost);
  const company = companies.get(sellerUserId);

  const row = await repo.inTransaction(async (tx) => {
    const sent = await repo.markIntroSent(tx, { id, sellerUserId, message, at: now });
    if (!sent) return undefined;
    // The post's reply count on the board (12 Dec 2026): once per seller, with the message.
    await recordGarageReply(tx, { postId: post.id, sellerUserId, at: now });
    await sendGarageReplyEmail(
      {
        to: buyer.email,
        fullName: buyer.fullName,
        postReference: post.reference,
        partName: post.partName,
        sellerName: company?.companyName ?? seller.fullName,
        sellerPlace: company ? `${company.city}, ${GCC_COUNTRY_NAMES[company.country]}` : "GCC",
        rfqId: id,
      },
      tx,
    );
    await enqueueJob(CHAT_QUEUE, "open-rfq-chat", { rfqId: id }, { dedupeKey: `chat-open-${id}`, maxAttempts: 8, tx });
    return sent;
  });

  if (!row) {
    // A double click (the first one sent it), or the request changed meanwhile.
    const latest = await ownAsSeller(sellerUserId, id);
    if (latest.sellerIntroAt) return one(toSellerRfqs([latest], now));
    throw notAllowed(latest, now, "answered");
  }
  wakeWorker();
  logger.info({ rfqId: id, garagePostId: row.garagePostId }, "Garage reply sent");
  return one(toSellerRfqs([row], now));
}

// ---------------------------------------------------------------- expiry (background worker)

/** Close every open request whose time is up. Safe to run from several API copies at once. */
export async function expireDueRfqs(now = new Date()): Promise<number> {
  let total = 0;
  for (;;) {
    const count = await repo.expireDue(now, 500);
    total += count;
    if (count < 500) return total;
  }
}

// ---------------------------------------------------------------- helpers

function notAllowed(current: RfqRow, now: Date, verb: string) {
  const state = effective(current, now).status;
  if (state === "open") return conflict("This request was just changed. Reload to see its current state.");
  return conflict(`This request is ${state === "quoted" ? "already quoted" : state}; it cannot be ${verb} now.`);
}

function encodeCursor(row: RfqRow): string {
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

// ---------------------------------------------------------------- for the chat module (Day 10)

/** What the chat needs about a request: who its two sides are. Undefined if it does not exist. */
export async function getRfqForChat(
  id: string,
): Promise<
  | {
      id: string;
      reference: string;
      buyerUserId: string;
      sellerUserId: string;
      partName: string;
      chatOpenedAt: Date | null;
      isGarageReply: boolean;
      /** Garage reply: the seller's first message, or null while it is still their draft. */
      garageIntro: { message: string } | null;
    }
  | undefined
> {
  const row = await repo.findRfq(id);
  if (!row) return undefined;
  return {
    id: row.id,
    reference: reference(row.number),
    buyerUserId: row.buyerUserId,
    sellerUserId: row.sellerUserId,
    partName: row.partName,
    chatOpenedAt: row.chatOpenedAt,
    isGarageReply: row.garagePostId !== null,
    garageIntro: row.sellerIntroAt ? { message: row.sellerIntro ?? "" } : null,
  };
}

export async function markRfqChatOpened(id: string, at = new Date()): Promise<void> {
  await repo.markChatOpened(id, at);
}

/** The caller's requests whose chat is not open yet (newest first). */
export async function listRfqsWithoutChat(side: "buyer" | "seller", userId: string, limit = 50): Promise<string[]> {
  return repo.listWithoutChat(side, userId, limit);
}


// ---------------------------------------------------------------- for the quotation module (Day 11)

/** What a quotation needs about its request. Undefined if it does not exist. */
export async function getRfqForQuote(id: string, now = new Date()): Promise<
  | {
      id: string;
      reference: string;
      status: RfqStatus;
      buyerUserId: string;
      sellerUserId: string;
      partName: string;
      partNumber: string | null;
      quantity: number;
      deliveryCity: string;
      deliveryCountry: GccCountry;
      /** A Garage reply whose first message the seller has not sent yet. */
      awaitingIntro: boolean;
    }
  | undefined
> {
  const row = await repo.findRfq(id);
  if (!row) return undefined;
  return {
    id: row.id,
    reference: reference(row.number),
    status: effective(row, now).status,
    buyerUserId: row.buyerUserId,
    sellerUserId: row.sellerUserId,
    partName: row.partName,
    partNumber: row.partNumber,
    quantity: row.quantity,
    deliveryCity: row.deliveryCity,
    deliveryCountry: row.deliveryCountry as GccCountry,
    awaitingIntro: row.garagePostId !== null && row.sellerIntroAt === null,
  };
}

/**
 * Inside the quotation's transaction: move the request to "quoted" (only for
 * its seller, only from RFQ_TRANSITIONS.quote.from, an open one only before
 * it expires). The row stays locked until the transaction ends, so two
 * quotations for one request are written one after the other. False when not allowed.
 */
/** Lock this buyer's request for an order (Day 12), in the order's transaction. Its stored status, or undefined. */
export async function lockRfqForOrder(tx: repo.Tx, input: { rfqId: string; buyerUserId: string }): Promise<RfqStatus | undefined> {
  return (await repo.lockForOrder(tx, { id: input.rfqId, buyerUserId: input.buyerUserId }))?.status;
}

export async function markRfqQuoted(tx: repo.Tx, input: { rfqId: string; sellerUserId: string; at: Date }): Promise<boolean> {
  const t = RFQ_TRANSITIONS.quote;
  return repo.markQuoted(tx, { id: input.rfqId, sellerUserId: input.sellerUserId, from: [...t.from], to: t.to, at: input.at });
}

/** For the admin "Users" page. */
export function countRfqsForUser(userId: string): Promise<number> {
  return repo.countForUser(userId);
}
