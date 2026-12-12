import { z } from "zod";
import { rfqNeededBySchema } from "./rfq";
import { gccCountrySchema } from "./seller";

/**
 * Garage (developer request, 30 Nov 2026): a buyer who cannot find a part on
 * Muhrak posts it ("I'm looking for this part") on the public /garage page.
 * Sellers browse the posts; a seller who has the part approaches the buyer
 * and it continues as a normal quote request (seller side comes next).
 *
 * Lifecycle (transitions in garage.service.ts, one place):
 *   open -> closed   (the buyer: found it, or no longer needed)
 *   open -> expired  (GARAGE_POST_DAYS after posting; counted on read)
 *   open | closed -> removed (an admin hides it; later)
 *
 * Privacy: a post shows the buyer's FIRST name and delivery city only, never
 * email, phone or address, and contact details are refused in the text.
 */

/** A post stays open this many days (developer-approved default, 30 Nov 2026). */
export const GARAGE_POST_DAYS = 14;

export const GARAGE_LIMITS = {
  /** Open posts one buyer can have at a time. */
  maxOpenPerBuyer: 5,
  minPhotos: 1,
  maxPhotos: 4,
  maxQuantity: 100_000,
  maxCaption: 200,
} as const;

export const garagePostStatusSchema = z.enum(["open", "closed", "expired", "removed"]);
export type GaragePostStatus = z.infer<typeof garagePostStatusSchema>;

export const GARAGE_STATUS_LABELS: Record<GaragePostStatus, string> = {
  open: "Open",
  closed: "Closed",
  expired: "Expired",
  removed: "Removed by Muhrak",
};

export const garageConditionSchema = z.enum(["any", "new", "used"]);
export type GarageCondition = z.infer<typeof garageConditionSchema>;

export const GARAGE_CONDITION_LABELS: Record<GarageCondition, string> = {
  any: "New or used",
  new: "New only",
  used: "Used is fine",
};

/**
 * Phone numbers, emails and links in a post's text. Buyers and sellers deal
 * through Muhrak, and a public post must not expose anyone's contact details.
 * International numbers (+968 / 00968 …), Gulf mobile numbers (8 digits, or
 * 05x xxx xxxx), emails and web or chat links.
 */
const CONTACT_PATTERNS = [
  /[^\s@]+@[^\s@]+\.[a-z]{2,}/i,
  /(?:https?:\/\/|www\.|wa\.me|t\.me)/i,
  /(?:\+|\b00)\s?\d(?:[\s-]?\d){7,}/,
  /\b0?5\d(?:[\s-]?\d){7}\b/,
  /\b[3-9]\d{3}[\s-]?\d{4}\b/,
];

export const GARAGE_NO_CONTACT = "Leave out phone numbers, emails and links. Sellers reply to you through Muhrak.";

export function hasContactDetails(text: string): boolean {
  return CONTACT_PATTERNS.some((pattern) => pattern.test(text));
}

const noContact = (value: string | null) => !value || !hasContactDetails(value);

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

const optionalParagraph = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^(?:[^\p{Cc}]|\r|\n)*$/u, "Use plain text only")
    .nullable()
    .transform((value) => (value ? value : null));

/**
 * POST /v1/buyer/garage. `postKey` is made by the browser when the form
 * opens: sending the same form twice returns the first post. The photos are
 * the buyer's own checked part photos (uploaded first), attached once.
 */
export const garagePostCreateSchema = z.object({
  postKey: z.string().uuid(),
  photoUploadIds: z
    .array(z.string().uuid())
    .min(GARAGE_LIMITS.minPhotos, "Add at least one photo of the part")
    .max(GARAGE_LIMITS.maxPhotos, `Up to ${GARAGE_LIMITS.maxPhotos} photos`)
    .refine((ids) => new Set(ids).size === ids.length, "The same photo was added twice"),
  /** The buyer's own line shown above the photo, e.g. "Does anyone have this?" (12 Dec 2026). */
  caption: optionalLine(GARAGE_LIMITS.maxCaption).refine(noContact, GARAGE_NO_CONTACT).default(null),
  partName: line(2, 120).refine(noContact, GARAGE_NO_CONTACT),
  partNumber: optionalLine(40),
  /** Machine it is for, e.g. "Kobelco SK380, 2015". */
  fitment: optionalLine(100).refine(noContact, GARAGE_NO_CONTACT),
  quantity: z.number().int().min(1, "At least 1").max(GARAGE_LIMITS.maxQuantity, "Too many"),
  condition: garageConditionSchema,
  neededBy: rfqNeededBySchema,
  deliveryCountry: gccCountrySchema,
  deliveryCity: line(2, 60).refine(noContact, GARAGE_NO_CONTACT),
  note: optionalParagraph(1000).refine(noContact, GARAGE_NO_CONTACT),
});
export type GaragePostCreateInput = z.infer<typeof garagePostCreateSchema>;

export const garageListQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(48).default(24),
});
export type GarageListQuery = z.infer<typeof garageListQuerySchema>;

/** A post on the board: what anyone may see. Photo links are short-lived. */
export const garagePostCardSchema = z.object({
  id: z.string().uuid(),
  /** Human reference, e.g. "GP-1001". */
  reference: z.string(),
  status: garagePostStatusSchema,
  /** The buyer's caption above the photo (null on posts without one). */
  caption: z.string().nullable(),
  partName: z.string(),
  partNumber: z.string().nullable(),
  fitment: z.string().nullable(),
  quantity: z.number().int(),
  condition: garageConditionSchema,
  neededBy: rfqNeededBySchema,
  deliveryCity: z.string(),
  deliveryCountryName: z.string(),
  /** The buyer's first name only. */
  buyerFirstName: z.string(),
  /** A short-lived link to the first photo (null if it cannot be linked). */
  photoUrl: z.string().url().nullable(),
  photoCount: z.number().int(),
  createdAt: z.string(),
  expiresAt: z.string(),
  closedAt: z.string().nullable(),
  /** Sellers who opened the post, and sellers who replied (sent a message), each counted once (12 Dec 2026). Counts only, never who. */
  sellerViewCount: z.number().int(),
  replyCount: z.number().int(),
});
export type GaragePostCard = z.infer<typeof garagePostCardSchema>;

export const garagePostSchema = garagePostCardSchema.extend({
  note: z.string().nullable(),
  /** Every photo (up to 4), short-lived links, first one first. */
  photoUrls: z.array(z.string().url()),
});
export type GaragePost = z.infer<typeof garagePostSchema>;

export const garageListResponseSchema = z.object({
  items: z.array(garagePostCardSchema),
  nextCursor: z.string().nullable(),
});
export type GarageListResponse = z.infer<typeof garageListResponseSchema>;

/** The buyer's own posts: every status, and how many are open (the limit). */
export const buyerGarageListResponseSchema = garageListResponseSchema.extend({
  openCount: z.number().int(),
});
export type BuyerGarageListResponse = z.infer<typeof buyerGarageListResponseSchema>;

export const garagePostResponseSchema = z.object({ post: garagePostSchema });
export type GaragePostResponse = z.infer<typeof garagePostResponseSchema>;
