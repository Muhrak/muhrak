import { z } from "zod";

/**
 * Payload of a "send-email" job. The API adds the job; the worker validates
 * it with this schema, renders the template and calls the email provider.
 * One entry per template, so a template's data is checked field by field.
 */
export const EMAIL_QUEUE = "email";

/**
 * Whose email it is, for its look (developer request, 8 Dec 2026): buyer
 * emails in the buyer blue, seller emails in the seller orange, admin and
 * unknown in the neutral Muhrak look. Set on the account emails that both
 * sides receive; the others are for one side only (see the web-free
 * `emailTheme` in worker/email/templates.ts).
 */
export const emailSideSchema = z.enum(["buyer", "seller", "admin"]);
export type EmailSide = z.infer<typeof emailSideSchema>;

export const emailJobSchema = z.discriminatedUnion("template", [
  z.object({
    template: z.literal("password-reset"),
    to: z.string().email(),
    data: z.object({
      side: emailSideSchema.optional(),
      fullName: z.string(),
      resetUrl: z.string().url(),
      expiresInMinutes: z.number().int().positive(),
    }),
  }),
  z.object({
    template: z.literal("verify-email"),
    to: z.string().email(),
    data: z.object({
      side: emailSideSchema.optional(),
      fullName: z.string(),
      code: z.string().regex(/^\d{6}$/),
      expiresInMinutes: z.number().int().positive(),
    }),
  }),
  z.object({
    /** An admin suspended the account; the reason is shown. */
    template: z.literal("account-suspended"),
    to: z.string().email(),
    data: z.object({
      side: emailSideSchema.optional(), fullName: z.string(), reason: z.string() }),
  }),
  z.object({
    /** An admin reinstated a suspended account. */
    template: z.literal("account-reinstated"),
    to: z.string().email(),
    data: z.object({
      side: emailSideSchema.optional(), fullName: z.string(), loginUrl: z.string().url() }),
  }),
  z.object({
    /** The password was changed from account settings; a warning in case it was not the owner. */
    template: z.literal("password-changed"),
    to: z.string().email(),
    data: z.object({
      side: emailSideSchema.optional(),
      fullName: z.string(),
      resetUrl: z.string().url(),
    }),
  }),
  z.object({
    /** Someone signed up with an email that already has an account. */
    template: z.literal("account-exists"),
    to: z.string().email(),
    data: z.object({
      side: emailSideSchema.optional(),
      fullName: z.string(),
      loginUrl: z.string().url(),
      resetUrl: z.string().url(),
    }),
  }),
  z.object({
    template: z.literal("seller-verified"),
    to: z.string().email(),
    data: z.object({
      fullName: z.string(),
      companyName: z.string(),
      dashboardUrl: z.string().url(),
    }),
  }),
  z.object({
    template: z.literal("seller-changes-needed"),
    to: z.string().email(),
    data: z.object({
      fullName: z.string(),
      companyName: z.string(),
      reason: z.string().nullable(),
      /** Rejected documents with the reason for each. */
      documents: z.array(z.object({ label: z.string(), reason: z.string() })),
      verificationUrl: z.string().url(),
    }),
  }),
  z.object({
    /** Garage (30 Nov 2026): a seller replied "I have this part" to the buyer's post. */
    template: z.literal("garage-reply"),
    to: z.string().email(),
    data: z.object({
      fullName: z.string(),
      postReference: z.string(),
      partName: z.string(),
      sellerName: z.string(),
      sellerPlace: z.string(),
      chatUrl: z.string().url(),
    }),
  }),
  z.object({
    /** Garage (2 Dec 2026): an admin removed the buyer's post. */
    template: z.literal("garage-removed"),
    to: z.string().email(),
    data: z.object({
      fullName: z.string(),
      postReference: z.string(),
      partName: z.string(),
      reason: z.string(),
      garageUrl: z.string().url(),
    }),
  }),
  z.object({
    /** A buyer sent the seller a quote request. */
    template: z.literal("rfq-new"),
    to: z.string().email(),
    data: z.object({
      fullName: z.string(),
      reference: z.string(),
      buyerName: z.string(),
      partName: z.string(),
      partNumber: z.string().nullable(),
      quantity: z.string(),
      neededBy: z.string(),
      deliverTo: z.string(),
      inboxUrl: z.string().url(),
      /** To a manufacturer (6 Dec 2026): an inquiry answered in chat, not a quote request. */
      inquiry: z.boolean().default(false),
    }),
  }),
  z.object({
    /**
     * Cash on delivery orders (Day 13, 29 Nov 2026):
     * - placed:    to the seller, a buyer ordered (confirm or decline by respondBy)
     * - confirmed: to the buyer, the seller confirmed
     * - declined:  to the buyer, the seller declined (with the reason)
     * - cancelled: to the seller, the buyer cancelled
     * - lapsed:    to both, the seller did not answer in time
     * Fulfilment (Day 14, 30 Nov 2026):
     * - shipped:   to the buyer (courier and tracking in `reason`, if given)
     * - delivered: to the buyer, confirm receipt or report a problem
     * - refused:   to the buyer, the seller says the parts were refused
     * - completed: to the seller, the order is complete
     * - problem:   to the seller and the admins, the buyer's note in `reason`
     * Admin "Orders" (29 Nov 2026), to both sides:
     * - admin_cancelled: Muhrak cancelled the order, the admin's reason in `reason`
     * - resolved:        Muhrak closed the problem report, the outcome and note in `reason`
     */
    template: z.literal("order-update"),
    to: z.string().email(),
    data: z.object({
      kind: z.enum(["placed", "confirmed", "declined", "cancelled", "lapsed", "shipped", "delivered", "refused", "completed", "problem", "admin_cancelled", "resolved"]),
      /** Who reads it. */
      side: z.enum(["buyer", "seller", "admin"]),
      fullName: z.string(),
      orderReference: z.string(),
      /** The other party: the seller's company for the buyer, the buyer's name for the seller. */
      counterpartName: z.string(),
      total: z.string(),
      deliveryDays: z.number().int().positive(),
      respondBy: z.string().nullable(),
      reason: z.string().nullable(),
      orderUrl: z.string().url(),
    }),
  }),
  z.object({
    /** A seller sent the buyer a quotation (Day 11). */
    template: z.literal("quote-new"),
    to: z.string().email(),
    data: z.object({
      fullName: z.string(),
      quoteReference: z.string(),
      rfqReference: z.string(),
      sellerName: z.string(),
      partName: z.string(),
      itemCount: z.number().int().positive(),
      total: z.string(),
      deliveryDays: z.number().int().positive(),
      validUntil: z.string(),
      revised: z.boolean(),
      requestUrl: z.string().url(),
    }),
  }),
  z.object({
    /** An admin decided on a verified seller's updates (21 Nov 2026). */
    template: z.literal("seller-update-reviewed"),
    to: z.string().email(),
    data: z.object({
      fullName: z.string(),
      companyName: z.string(),
      approved: z.array(z.string()),
      rejected: z.array(z.object({ label: z.string(), reason: z.string() })),
      verificationUrl: z.string().url(),
    }),
  }),
  z.object({
    /**
     * Error alert to an admin (Day 18, 7 Dec 2026): server errors and jobs
     * that failed for good in the last period. Counts and route patterns
     * only, never error texts or personal data (those are in the logs).
     */
    template: z.literal("ops-alert"),
    to: z.string().email(),
    data: z.object({
      fullName: z.string(),
      /** The period, as Oman-time text, e.g. "7 Dec 2026, 14:00 to 14:15". */
      period: z.string(),
      serverErrors: z.number().int(),
      routes: z.array(z.object({ route: z.string(), count: z.number().int() })),
      failedJobs: z.array(z.object({ queue: z.string(), name: z.string(), count: z.number().int() })),
    }),
  }),
  z.object({
    /**
     * To every admin (developer request, 7 Dec 2026): a seller or manufacturer sent their company for
     * verification. Company name, kind and country only; the documents stay in the console.
     */
    template: z.literal("seller-review-requested"),
    to: z.string().email(),
    data: z.object({
      fullName: z.string(),
      companyName: z.string(),
      /** "Parts seller" or "Manufacturer". */
      kind: z.string(),
      country: z.string(),
      /** Again after "changes needed". */
      resubmitted: z.boolean(),
      reviewUrl: z.string().url(),
    }),
  }),
]);
export type EmailJob = z.infer<typeof emailJobSchema>;
