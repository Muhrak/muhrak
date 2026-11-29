import { z } from "zod";
import { verificationStatusSchema } from "./seller";

/**
 * Admin console "Users" (29 Nov 2026): every buyer and seller account.
 * The admin can search and filter, open an account, suspend or reinstate
 * it (password asked again, reason required, audit logged, the user is
 * emailed), sign it out of every device, and send a password reset link.
 * Admin accounts are not listed and cannot be changed here.
 */

export const adminUserRoleSchema = z.enum(["buyer", "seller"]);
export type AdminUserRole = z.infer<typeof adminUserRoleSchema>;

/** active: can sign in · unverified: has not entered the email code yet · suspended: blocked by an admin. */
export const accountStatusSchema = z.enum(["active", "unverified", "suspended"]);
export type AccountStatus = z.infer<typeof accountStatusSchema>;

/** Error code of a login or request refused because the account is suspended. */
export const ACCOUNT_SUSPENDED = "account_suspended";

export const SUSPEND_REASON_MAX = 500;

/** Plain text: no control characters other than line breaks, no invisible direction overrides. */
function isPlainText(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0)!;
    if (code === 10) continue;
    if (code < 32 || (code >= 0x7f && code <= 0x9f)) return false;
    if (code === 0x2028 || code === 0x2029 || (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069)) return false;
  }
  return true;
}

/** GET /v1/admin/users?q=&role=&status=&cursor=&limit= (newest first). */
export const adminUserListQuerySchema = z.object({
  /** Part of a name or an email. */
  q: z.string().trim().max(120).optional().transform((value) => (value ? value : undefined)),
  role: adminUserRoleSchema.optional(),
  status: accountStatusSchema.optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type AdminUserListQuery = z.infer<typeof adminUserListQuerySchema>;

export const adminUserSummarySchema = z.object({
  id: z.string().uuid(),
  email: z.string(),
  fullName: z.string(),
  role: adminUserRoleSchema,
  status: accountStatusSchema,
  createdAt: z.string(),
  suspendedAt: z.string().nullable(),
});
export type AdminUserSummary = z.infer<typeof adminUserSummarySchema>;

export const adminUserListSchema = z.object({
  items: z.array(adminUserSummarySchema),
  /** Pass back as `cursor` for the next page; null on the last page. */
  nextCursor: z.string().nullable(),
});
export type AdminUserList = z.infer<typeof adminUserListSchema>;

/** GET /v1/admin/users/stats */
export const adminUserStatsSchema = z.object({
  total: z.number().int(),
  buyers: z.number().int(),
  sellers: z.number().int(),
  suspended: z.number().int(),
  unverified: z.number().int(),
  /** Accounts created in the last 7 days. */
  newThisWeek: z.number().int(),
});
export type AdminUserStats = z.infer<typeof adminUserStatsSchema>;

/** One admin action on the account, from the audit log. */
export const adminUserEventSchema = z.object({
  action: z.enum(["suspended", "reinstated", "signed_out", "password_reset_sent"]),
  actorName: z.string(),
  reason: z.string().nullable(),
  createdAt: z.string(),
});
export type AdminUserEvent = z.infer<typeof adminUserEventSchema>;

/** GET /v1/admin/users/:id */
export const adminUserDetailSchema = adminUserSummarySchema.extend({
  emailVerifiedAt: z.string().nullable(),
  suspendedReason: z.string().nullable(),
  suspendedByName: z.string().nullable(),
  /** When the newest sign-in started (null: never signed in). */
  lastSignInAt: z.string().nullable(),
  /** Devices signed in now (refresh tokens still valid). */
  activeSessions: z.number().int(),
  /** Sellers: the company and its verification. */
  seller: z.object({ companyName: z.string(), verificationStatus: verificationStatusSchema }).nullable(),
  activity: z.object({
    requests: z.number().int(),
    orders: z.number().int(),
    /** Orders not finished yet (placed, confirmed, packed, shipped, delivered, awaiting payment, paid). */
    openOrders: z.number().int(),
  }),
  history: z.array(adminUserEventSchema),
});
export type AdminUserDetail = z.infer<typeof adminUserDetailSchema>;

/** The admin's own password, asked again before suspending or reinstating. */
const confirmPasswordSchema = z.string().min(1, "Enter your password").max(200);

const reasonSchema = z
  .string()
  .trim()
  .min(10, "Write at least 10 characters")
  .max(SUSPEND_REASON_MAX, `Keep it under ${SUSPEND_REASON_MAX} characters`)
  .refine(isPlainText, "Use plain text only");

/** POST /v1/admin/users/:id/suspend. The reason is emailed to the user and kept in the audit log. */
export const suspendUserSchema = z.object({ reason: reasonSchema, password: confirmPasswordSchema });
export type SuspendUserInput = z.infer<typeof suspendUserSchema>;

/** POST /v1/admin/users/:id/reinstate. The note stays in the audit log only. */
export const reinstateUserSchema = z.object({ reason: reasonSchema, password: confirmPasswordSchema });
export type ReinstateUserInput = z.infer<typeof reinstateUserSchema>;
