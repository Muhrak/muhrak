import { z } from "zod";
import { garageConditionSchema, garagePostStatusSchema } from "./garage";
import { rfqNeededBySchema } from "./rfq";

/**
 * Admin console "Garage" (2 Dec 2026, Day 15): every buyer post, so an admin
 * can take down spam, scams or abuse before it expires. Removing asks for
 * the admin's password and a reason, is audited, hides the post from the
 * board at once (sellers can no longer reply) and emails the buyer the
 * reason. Posts are never deleted.
 */

/** List views: open = on the board now (not expired). */
export const adminGarageViewSchema = z.enum(["open", "removed", "all"]);
export type AdminGarageView = z.infer<typeof adminGarageViewSchema>;

/** GET /v1/admin/garage?q=&view=&cursor=&limit= (newest first). `q`: a post number (GP-1001 or 1001) or words of the part name. */
export const adminGarageListQuerySchema = z.object({
  q: z.string().trim().max(120).optional().transform((value) => (value ? value : undefined)),
  view: adminGarageViewSchema.default("open"),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type AdminGarageListQuery = z.infer<typeof adminGarageListQuerySchema>;

export const adminGaragePostSummarySchema = z.object({
  id: z.string().uuid(),
  reference: z.string(),
  status: garagePostStatusSchema,
  partName: z.string(),
  partNumber: z.string().nullable(),
  quantity: z.number().int(),
  deliveryCity: z.string(),
  deliveryCountryName: z.string(),
  buyer: z.object({ id: z.string().uuid(), name: z.string() }),
  /** A short-lived link to the first photo (null if it cannot be linked). */
  photoUrl: z.string().url().nullable(),
  createdAt: z.string(),
  expiresAt: z.string(),
});
export type AdminGaragePostSummary = z.infer<typeof adminGaragePostSummarySchema>;

export const adminGarageListResponseSchema = z.object({
  items: z.array(adminGaragePostSummarySchema),
  nextCursor: z.string().nullable(),
});
export type AdminGarageListResponse = z.infer<typeof adminGarageListResponseSchema>;

export const adminGaragePostSchema = adminGaragePostSummarySchema.extend({
  fitment: z.string().nullable(),
  condition: garageConditionSchema,
  neededBy: rfqNeededBySchema,
  caption: z.string().nullable(),
  note: z.string().nullable(),
  buyer: z.object({ id: z.string().uuid(), name: z.string(), email: z.string() }),
  photoUrls: z.array(z.string().url()),
  closedAt: z.string().nullable(),
  /** Set when an admin removed it. */
  removal: z.object({ reason: z.string(), by: z.string(), at: z.string() }).nullable(),
});
export type AdminGaragePost = z.infer<typeof adminGaragePostSchema>;

export const adminGaragePostResponseSchema = z.object({ post: adminGaragePostSchema });
export type AdminGaragePostResponse = z.infer<typeof adminGaragePostResponseSchema>;

/** Plain text: no control or direction-changing characters (newlines allowed). */
function isPlainText(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 10) continue;
    if (code < 32 || (code >= 0x7f && code <= 0x9f)) return false;
    if (code === 0x2028 || code === 0x2029 || (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069)) return false;
  }
  return true;
}

/** POST /v1/admin/garage/:id/remove: the reason is emailed to the buyer. */
export const adminRemoveGaragePostSchema = z.object({
  reason: z.string().trim().min(10, "Write at least 10 characters").max(500, "Keep it under 500 characters").refine(isPlainText, "Use plain text only"),
  password: z.string().min(1, "Enter your password").max(200),
});
export type AdminRemoveGaragePostInput = z.infer<typeof adminRemoveGaragePostSchema>;
