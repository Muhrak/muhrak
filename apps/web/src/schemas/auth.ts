import { z } from "zod";

/** Every account has exactly one role. Admins are created by other admins, never by sign-up. */
export const roleSchema = z.enum(["buyer", "seller", "admin"]);
export type Role = z.infer<typeof roleSchema>;

/**
 * What a seller account is (developer decision, 6 Dec 2026), chosen at
 * sign-up and fixed: a parts seller (quotations and orders) or a
 * manufacturer (a catalogue and chat with buyers; no quotations, no orders).
 */
export const sellerKindSchema = z.enum(["seller", "manufacturer"]);
export type SellerKind = z.infer<typeof sellerKindSchema>;

const emailSchema = z.string().trim().toLowerCase().email();
const passwordSchema = z.string().min(10, "Password must be at least 10 characters").max(200);

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(["buyer", "seller"]),
  /** Sellers only (ignored for buyers); a seller who leaves it out is a parts seller. */
  sellerKind: sellerKindSchema.optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;
// POST /v1/auth/register answers 202 with no body, whether or not the email
// already has an account (no enumeration). The new account cannot sign in
// until the 6-digit code from the verification email is entered.

/**
 * `role` is the side the user is logging in on. Buyer and seller are fully
 * separate: an account can only log in on its own side (strict rule).
 */
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
  role: roleSchema,
  /** Admins only: the 6-digit code from the authenticator app (two-factor login). */
  totpCode: z
    .string()
    .max(20)
    // Apps show the code as "123 456": spaces are ignored.
    .transform((value) => value.replace(/\s+/g, ""))
    .pipe(z.string().regex(/^\d{6}$/, "Enter the 6-digit code from your authenticator app"))
    .optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

/**
 * Error codes of an admin login whose password was right (401): the
 * authenticator code is still needed, or it was wrong / already used.
 * 403 `two_factor_not_set_up`: the admin has no authenticator key yet.
 */
export const TWO_FACTOR_REQUIRED = "two_factor_required";
export const TWO_FACTOR_INVALID = "two_factor_invalid";
export const TWO_FACTOR_NOT_SET_UP = "two_factor_not_set_up";

/**
 * POST /v1/auth/refresh and /v1/auth/logout. The refresh token itself is in
 * an httpOnly cookie for that side (scripts cannot read it); the body only
 * says which side's session to use.
 */
export const sessionSideSchema = z.object({
  role: roleSchema,
});
export type SessionSideInput = z.infer<typeof sessionSideSchema>;

/** What the API returns about a user. Never includes the password hash. */
export const publicUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string(),
  fullName: z.string(),
  role: roleSchema,
  /** Sellers only; null for buyers and admins (and in sessions saved before 6 Dec 2026). */
  sellerKind: sellerKindSchema.nullable().default(null),
  createdAt: z.string(),
});
export type PublicUser = z.infer<typeof publicUserSchema>;

/**
 * Register, login and refresh. The short-lived access token is kept in
 * memory by the client; the refresh token never appears in a body (it is
 * set as an httpOnly cookie).
 */
export const authResponseSchema = z.object({
  user: publicUserSchema,
  accessToken: z.string(),
});
export type AuthResponse = z.infer<typeof authResponseSchema>;

/** POST /v1/auth/forgot-password. Always answers 202, whether or not the email has an account. */
export const forgotPasswordSchema = z.object({
  email: emailSchema,
});
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

/** POST /v1/auth/reset-password. The token comes from the link in the reset email. */
export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/** The 6-digit code from the verification email. */
export const emailCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit code from the email");

/**
 * POST /v1/auth/verify-email. A correct code verifies the email and signs
 * the user in on `role`'s side (answers like login: user + access token,
 * refresh token in the cookie).
 */
export const verifyEmailCodeSchema = z.object({
  email: emailSchema,
  code: emailCodeSchema,
  role: z.enum(["buyer", "seller"]),
});
export type VerifyEmailCodeInput = z.infer<typeof verifyEmailCodeSchema>;

/** POST /v1/auth/resend-verification: a new code. Always answers 202, whether or not the email has an account. */
export const resendVerificationSchema = z.object({
  email: emailSchema,
});
export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>;

/** Error code of a login refused because the email is not verified yet (403). */
export const EMAIL_NOT_VERIFIED = "email_not_verified";

// ---------------------------------------------------------------- account settings (buyer and seller)

/** A person's name: no control characters (it goes into emails and other people's screens). */
const fullNameSchema = z
  .string()
  .trim()
  .min(2, "Enter your full name")
  .max(120, "At most 120 characters")
  .regex(/^[^\p{Cc}]*$/u, "Use letters, spaces and normal punctuation only");

/** PATCH /v1/auth/account/profile: answers { user }. The email cannot be changed here. */
export const updateProfileSchema = z.object({ fullName: fullNameSchema });
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

/**
 * POST /v1/auth/account/password: answers like login (a new session for
 * this device; every other session is signed out). `role` is the side of
 * the session and must match the access token.
 */
export const changePasswordSchema = z
  .object({
    role: z.enum(["buyer", "seller"]),
    currentPassword: z.string().min(1, "Enter your current password").max(200),
    newPassword: passwordSchema,
  })
  .refine((value) => value.newPassword !== value.currentPassword, {
    path: ["newPassword"],
    message: "Choose a password different from the current one",
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/** POST /v1/auth/account/sign-out-everywhere: ends every session of the account, this one too (204). */
export const signOutEverywhereSchema = z.object({ role: z.enum(["buyer", "seller"]) });
export type SignOutEverywhereInput = z.infer<typeof signOutEverywhereSchema>;

/** Error code of a wrong current password (403, so the client does not refresh and resend it). */
export const PASSWORD_INCORRECT = "password_incorrect";

/** GET /v1/auth/me */
export const meResponseSchema = z.object({
  user: publicUserSchema,
});
export type MeResponse = z.infer<typeof meResponseSchema>;

// ---------------------------------------------------------------- Continue with Google (buyers, 3 Dec 2026)

/**
 * Why a Google sign-in ended on the login page instead of the account
 * (`/buyer/login?google_error=<code>`). The web app shows a message per code.
 */
export const GOOGLE_SIGN_IN_ERRORS = ["unavailable", "cancelled", "expired", "wrong_side", "suspended", "failed"] as const;
export type GoogleSignInErrorCode = (typeof GOOGLE_SIGN_IN_ERRORS)[number];

/** GET /v1/auth/google/start?next=/path: where to go after signing in (checked again by the web app). */
export const googleStartQuerySchema = z.object({ next: z.string().max(500).optional() });

/** GET /v1/auth/google/callback: what Google sends back (a code, or an error such as access_denied). */
export const googleCallbackQuerySchema = z.object({
  code: z.string().min(1).max(2048).optional(),
  state: z.string().min(1).max(200).optional(),
  error: z.string().max(100).optional(),
});
