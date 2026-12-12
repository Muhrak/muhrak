import { z } from "zod";
import { productUnitSchema } from "./catalog";
import { gccCountrySchema } from "./seller";
import { hasContactDetails, hasLetters, isPartNumber, isPlaceName, NO_CONTACT_MESSAGE, PART_NUMBER_MESSAGE, PLACE_NAME_MESSAGE } from "./text-rules";

/**
 * Quote requests (RFQs), Day 9. A buyer asks ONE seller for a price on one
 * of that seller's live products (developer decision, 15 Nov 2026: one
 * seller per request, as in Figma "Request quote – Sent v2"). To ask three
 * sellers, the buyer sends three requests. Garage (30 Nov 2026): a seller
 * replying "I have this part" to a buyer's post also makes a request, for
 * that post instead of a product (POST /v1/seller/rfqs/garage/:postId).
 *
 * Lifecycle (transitions in rfq.service.ts, one place):
 *   open -> quoted    (seller sends a quotation; Day 11)
 *   open -> declined  (seller)
 *   open -> cancelled (buyer)
 *   open -> expired   (no answer within RFQ_EXPIRY_DAYS)
 */

/** An unanswered request closes by itself after this many days (developer decision, 15 Nov 2026). */
export const RFQ_EXPIRY_DAYS = 7;

export const RFQ_LIMITS = {
  maxQuantity: 100_000,
  /** Open requests one buyer can have at a time (abuse cap). */
  maxOpenPerBuyer: 50,
} as const;

export const rfqStatusSchema = z.enum(["open", "quoted", "declined", "cancelled", "expired"]);
export type RfqStatus = z.infer<typeof rfqStatusSchema>;

export const RFQ_STATUS_LABELS: Record<RfqStatus, string> = {
  open: "Waiting for reply",
  quoted: "Quoted",
  declined: "Declined",
  cancelled: "Cancelled",
  expired: "Expired",
};

export const rfqNeededBySchema = z.enum(["asap", "one_week", "two_weeks", "one_month", "flexible"]);
export type RfqNeededBy = z.infer<typeof rfqNeededBySchema>;

export const RFQ_NEEDED_BY_LABELS: Record<RfqNeededBy, string> = {
  asap: "As soon as possible",
  one_week: "Within 1 week",
  two_weeks: "Within 2 weeks",
  one_month: "Within 1 month",
  flexible: "No rush",
};

/** Plain single-line text: no control characters (they break emails, logs and layouts). */
const line = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .regex(/^[^\p{Cc}]*$/u, "Use plain text only");

const optionalLine = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[^\p{Cc}]*$/u, "Use plain text only")
    .nullable()
    .transform((value) => (value ? value : null));

/** Multi-line text: newlines allowed, other control characters not. */
const optionalParagraph = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^(?:[^\p{Cc}]|\r|\n)*$/u, "Use plain text only")
    .nullable()
    .transform((value) => (value ? value : null));

/**
 * POST /v1/buyer/rfqs. The seller, the unit and the product are taken from
 * the product on the server, never from the client. `requestKey` is made by
 * the browser when the form opens: sending the same form twice (double
 * click, retry after a lost answer) returns the first request instead of
 * creating a second one.
 */
export const rfqCreateSchema = z.object({
  productId: z.string().uuid(),
  requestKey: z.string().uuid(),
  /** What the buyer needs, in their words (prefilled from the product). */
  partName: line(2, 120)
    .refine((value) => hasLetters(value, 2), "Describe the part in words, e.g. Hydraulic pump")
    .refine((value) => !hasContactDetails(value), NO_CONTACT_MESSAGE),
  partNumber: optionalLine(40).refine((value) => !value || isPartNumber(value), PART_NUMBER_MESSAGE),
  /** Machine it is for, e.g. "Kobelco SK380". */
  fitment: optionalLine(100)
    .refine((value) => !value || hasLetters(value, 2), "Name the machine, e.g. Kobelco SK380")
    .refine((value) => !value || !hasContactDetails(value), NO_CONTACT_MESSAGE),
  quantity: z.number().int().min(1, "At least 1").max(RFQ_LIMITS.maxQuantity, "Too many"),
  neededBy: rfqNeededBySchema,
  deliveryCountry: gccCountrySchema,
  /** A city or town in letters (12 Dec 2026: numbers were accepted). */
  deliveryCity: line(2, 60).refine(isPlaceName, PLACE_NAME_MESSAGE),
  note: optionalParagraph(1000).refine((value) => !value || !hasContactDetails(value), NO_CONTACT_MESSAGE),
  /**
   * The buyer's own finished Muhrak AI photo search, when the request starts
   * from it and the buyer shares the photo. The server checks it is theirs.
   */
  identificationId: z.string().uuid().optional(),
});
export type RfqCreateInput = z.infer<typeof rfqCreateSchema>;

/** POST /v1/seller/rfqs/:id/decline */
/** Garage reply: the seller's first message, sent with the post's card (it opens the chat). */
export const GARAGE_INTRO_MAX = 1000;

/** POST /v1/seller/rfqs/:id/garage-intro */
export const garageIntroSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Write a short message to the buyer")
    .max(GARAGE_INTRO_MAX, `At most ${GARAGE_INTRO_MAX} characters`)
    .regex(/^(?:[^\p{Cc}]|\r|\n)*$/u, "Use plain text only"),
});
export type GarageIntroInput = z.infer<typeof garageIntroSchema>;

export const rfqDeclineSchema = z.object({
  /** Optional: shown to the buyer. */
  reason: optionalLine(300).default(null),
});
export type RfqDeclineInput = z.infer<typeof rfqDeclineSchema>;

/** List tabs. Buyer: All / Open / Quoted / Closed. Seller: All / New (= open) / Replied (= quoted) / Closed. */
export const rfqListFilterSchema = z.enum(["all", "open", "quoted", "closed"]);
export type RfqListFilter = z.infer<typeof rfqListFilterSchema>;

export const rfqListQuerySchema = z.object({
  filter: rfqListFilterSchema.default("all"),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type RfqListQuery = z.infer<typeof rfqListQuerySchema>;

const rfqBaseSchema = z.object({
  id: z.string().uuid(),
  /** Human reference, e.g. "RQ-1001". */
  reference: z.string(),
  status: rfqStatusSchema,
  partName: z.string(),
  partNumber: z.string().nullable(),
  fitment: z.string().nullable(),
  quantity: z.number().int(),
  unit: productUnitSchema,
  neededBy: rfqNeededBySchema,
  deliveryCity: z.string(),
  deliveryCountryName: z.string(),
  note: z.string().nullable(),
  declineReason: z.string().nullable(),
  /** The buyer shared their own photo of the part (Muhrak AI). */
  hasBuyerPhoto: z.boolean(),
  /** A 10-minute link to that photo: only on a single request (GET by id), null in lists. */
  buyerPhotoUrl: z.string().url().nullable(),
  /** Every photo the buyer shared (up to 4), short-lived links, first one first: only on a single request; empty in lists. */
  buyerPhotoUrls: z.array(z.string().url()),
  /** The seller's product the request is about; null when it came from a Garage post. */
  product: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
      photoUrl: z.string().url().nullable(),
    })
    .nullable(),
  /** Garage (30 Nov 2026): the buyer's post the seller replied to ("I have this part"). */
  garagePost: z.object({ id: z.string().uuid(), reference: z.string() }).nullable(),
  createdAt: z.string(),
  expiresAt: z.string(),
  closedAt: z.string().nullable(),
});

/** What the buyer sees: the seller's public name and place, never contact details. */
export const buyerRfqSchema = rfqBaseSchema.extend({
  seller: z.object({
    id: z.string().uuid(),
    companyName: z.string(),
    city: z.string(),
    countryName: z.string(),
    /**
     * A manufacturer (6 Dec 2026): the request is an inquiry, answered in
     * chat only; no quotation or order follows.
     */
    isManufacturer: z.boolean().default(false),
  }),
});
export type BuyerRfq = z.infer<typeof buyerRfqSchema>;

/** What the seller sees: the buyer's name only (no email or phone; they deal through Muhrak). */
export const sellerRfqSchema = rfqBaseSchema.extend({
  buyer: z.object({ name: z.string() }),
  /** False until the seller first opens it (the unread dot). */
  seen: z.boolean(),
  /**
   * Garage reply (2 Dec 2026): true until the seller sends their first
   * message from Messages (then the chat opens and the buyer is told).
   * Always false for product requests.
   */
  awaitingIntro: z.boolean(),
});
export type SellerRfq = z.infer<typeof sellerRfqSchema>;

export const rfqCountsSchema = z.record(rfqListFilterSchema, z.number().int());

export const buyerRfqListResponseSchema = z.object({
  items: z.array(buyerRfqSchema),
  nextCursor: z.string().nullable(),
  counts: rfqCountsSchema,
});
export type BuyerRfqListResponse = z.infer<typeof buyerRfqListResponseSchema>;

export const sellerRfqListResponseSchema = z.object({
  items: z.array(sellerRfqSchema),
  nextCursor: z.string().nullable(),
  counts: rfqCountsSchema,
  /** Requests the seller has not opened yet (sidebar badge). */
  unseen: z.number().int(),
});
export type SellerRfqListResponse = z.infer<typeof sellerRfqListResponseSchema>;

export const buyerRfqResponseSchema = z.object({ rfq: buyerRfqSchema });
export type BuyerRfqResponse = z.infer<typeof buyerRfqResponseSchema>;

export const sellerRfqResponseSchema = z.object({ rfq: sellerRfqSchema });
export type SellerRfqResponse = z.infer<typeof sellerRfqResponseSchema>;

/** Garage replies a post can get (developer-approved default, 30 Nov 2026). */
export const GARAGE_MAX_REPLIES = 10;
