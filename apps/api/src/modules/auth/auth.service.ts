import type { ChangePasswordInput, LoginInput, Address, AddressInput, AddressListResponse, PublicUser, UpdateProfileInput, RegisterInput, ResetPasswordInput, Role, SellerKind, VerifyEmailCodeInput } from "../../schemas";
import { endAllSessions } from "./session-state";
import { env } from "../../config/env";
import type { BuyerDeliveryAddressRow, UserRow } from "../../db/schema";
import { ACCOUNT_SUSPENDED, ADDRESS_LIMIT, ADDRESS_LIMIT_REACHED, PHONE_NOT_VERIFIED, formatOmanMobile, governorateName, omanGovernorateSchema, PASSWORD_INCORRECT, TWO_FACTOR_INVALID, TWO_FACTOR_NOT_SET_UP, TWO_FACTOR_REQUIRED } from "../../schemas";
import { AppError, badRequest, conflict, emailNotVerified, forbidden, notFound, unauthorized } from "../../shared/errors";
import { logger } from "../../shared/logger";
import { hit, peek, reset, subjectHash, tooManyRequests, type Limit } from "../../shared/rate-limit";
import { sendAccountExistsEmail, sendPasswordChangedEmail, sendPasswordResetEmail, sendVerifyEmail } from "../notification";
import * as repo from "./auth.repository";
import { phoneVerificationRequired } from "./phone-verification.service";
import { hashPassword, verifyPassword } from "./password";
import {
  generateEmailCode,
  generateOneTimeToken,
  generateRefreshToken,
  hashEmailCode,
  hashOneTimeToken,
  hashRefreshToken,
  refreshTokenExpiry,
  sameHash,
  signAccessToken,
} from "./tokens";
import { base32Decode, base32Encode, generateTotpKey, matchTotp, openTotpKey, otpauthUri, sealTotpKey } from "./totp";

/**
 * Service layer: the business rules of the auth module.
 * It knows nothing about HTTP (no req/res) and writes no SQL.
 */

function toPublicUser(user: UserRow): PublicUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    sellerKind: user.sellerKind,
    createdAt: user.createdAt.toISOString(),
  };
}

/**
 * A new session. The routes layer puts `refreshToken` in an httpOnly cookie
 * and sends only `user` and `accessToken` in the body, so page scripts never
 * see the refresh token.
 */
export interface IssuedSession {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

/**
 * When a session's refresh token stops working. Buyers and sellers: the
 * usual long session. Admins (22 Nov 2026): after ADMIN_SESSION_IDLE_MINUTES
 * without a refresh, and never later than ADMIN_SESSION_MAX_HOURS after
 * the login that started the session.
 */
export function sessionExpiry(role: Role, sessionStartedAt: Date, now = new Date()): Date {
  if (role !== "admin") return refreshTokenExpiry(now);
  const idle = now.getTime() + env.ADMIN_SESSION_IDLE_MINUTES * 60_000;
  const hardEnd = sessionStartedAt.getTime() + env.ADMIN_SESSION_MAX_HOURS * 60 * 60_000;
  return new Date(Math.min(idle, hardEnd));
}

/**
 * A new token pair. `sessionStartedAt` is the login time (kept through
 * refreshes). Exported for google.service.ts (same module), not in index.ts.
 */
export async function issueTokens(user: UserRow, sessionStartedAt = new Date()): Promise<IssuedSession> {
  const refreshToken = generateRefreshToken();
  const refreshExpiresAt = sessionExpiry(user.role, sessionStartedAt);
  await repo.insertRefreshToken({
    userId: user.id,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt: refreshExpiresAt,
    sessionStartedAt,
  });
  const accessToken = await signAccessToken({ userId: user.id, role: user.role });
  return { user: toPublicUser(user), accessToken, refreshToken, refreshExpiresAt };
}

// ---------------------------------------------------------------- sign-up and email verification

const LOGIN_PAGE_BY_ROLE: Record<Role, string> = { buyer: "/buyer/login", seller: "/seller/login", admin: "/admin/login" };

/** A new code is not sent if the previous one went out less than this long ago. */
export const VERIFY_REQUEST_COOLDOWN_MS = 60_000;

/** Wrong guesses allowed per code; then it is dead and a new one must be requested. */
export const EMAIL_CODE_MAX_ATTEMPTS = 5;

/**
 * Code checks per address (any IP) per 15 minutes, on top of the per-code
 * limit, so guessing across many fresh codes stays hopeless.
 */
export const VERIFY_CODE_EMAIL_LIMIT: Limit = { name: "verify-code:email", max: 15, windowMs: 15 * 60_000 };

/**
 * At most this many sign-up related emails (verification codes and "you
 * already have an account") per address per hour, however many IPs ask, so
 * nobody can flood a stranger's inbox through the sign-up form.
 */
export const SIGNUP_EMAIL_LIMIT: Limit = { name: "signup:email", max: 5, windowMs: 60 * 60_000 };

/**
 * Sign up. The account is created UNVERIFIED and cannot sign in until the
 * 6-digit code from the verification email is entered (developer decision,
 * 14 Nov 2026; a code replaced the first version's link the same day). The caller gets the same answer whether or not the email already
 * has an account, so sign-up cannot be used to find out who is registered:
 * - new email: create the account and send the verification link;
 * - existing email: change nothing, and tell the owner by email that
 *   someone tried to sign up (with links to log in or reset the password).
 *   If the existing account is unverified (someone may have signed up with
 *   a stranger's email), the real owner gets in with "Forgot password",
 *   which also verifies the email.
 */
export async function register(input: RegisterInput, now = new Date()): Promise<void> {
  // Hash in both branches, so the time taken does not reveal the answer.
  const passwordHash = await hashPassword(input.password);
  if (!(await hit(SIGNUP_EMAIL_LIMIT, subjectHash(input.email))).allowed) return;

  const existing = await repo.findUserByEmail(input.email);
  if (existing) {
    // Admins are never contacted through the public sign-up form.
    if (existing.role === "admin") return;
    await sendAccountExistsEmail({
      side: existing.role,
      to: existing.email,
      fullName: existing.fullName,
      loginUrl: `${env.WEB_APP_URL}${LOGIN_PAGE_BY_ROLE[existing.role]}`,
      resetUrl: `${env.WEB_APP_URL}${RESET_PAGE_BY_ROLE[existing.role]}`,
      // At most one per address per minute (the job's unique key dedupes).
      dedupeKey: `${existing.id}-${Math.floor(now.getTime() / 60_000)}`,
    });
    return;
  }

  let user: UserRow;
  try {
    user = await repo.insertUser({
      email: input.email,
      passwordHash,
      fullName: input.fullName,
      role: input.role,
      // Fixed from here on: a seller's kind is chosen once, at sign-up.
      sellerKind: input.role === "seller" ? (input.sellerKind ?? "seller") : null,
    });
  } catch (err) {
    // Two sign-ups for the same new email at once: the unique email lets
    // exactly one through; the other behaves like "already exists".
    if (isUniqueViolation(err)) return;
    throw err;
  }
  await sendVerificationCode(user, now);
}

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | undefined;
  return e?.code === "23505" || e?.cause?.code === "23505";
}

/** Cancel older codes, store a new one (HMAC only) and queue the email. */
async function sendVerificationCode(user: UserRow, now: Date): Promise<void> {
  await repo.invalidateEmailVerificationTokensForUser(user.id);
  const code = generateEmailCode();
  const tokenHash = hashEmailCode(user.id, code);
  await repo.insertEmailVerificationToken({
    userId: user.id,
    tokenHash,
    expiresAt: new Date(now.getTime() + env.EMAIL_CODE_TTL_MINUTES * 60_000),
  });
  try {
    await sendVerifyEmail({
      side: user.role,
      to: user.email,
      fullName: user.fullName,
      code,
      expiresInMinutes: env.EMAIL_CODE_TTL_MINUTES,
      dedupeKey: tokenHash.slice(0, 32),
    });
  } catch (err) {
    // The queue is down. Cancel the code nobody will receive; the user can ask for a new one.
    await repo.invalidateEmailVerificationTokensForUser(user.id);
    logger.error({ err }, "Could not queue verification email");
    throw err;
  }
}

/**
 * "Send me a new code". Same answer for every email (no enumeration). Only
 * an unverified buyer or seller gets one, at most one a minute and five an
 * hour per address.
 */
export async function resendVerificationEmail(email: string, now = new Date()): Promise<void> {
  if (!(await hit(SIGNUP_EMAIL_LIMIT, subjectHash(email))).allowed) return;
  const user = await repo.findUserByEmail(email);
  // A Muhrak-managed manufacturer has no inbox and never signs in.
  if (!user || user.role === "admin" || user.emailVerifiedAt || user.managedAt) return;
  const latest = await repo.findLatestEmailVerificationToken(user.id);
  if (latest && !latest.usedAt && now.getTime() - latest.createdAt.getTime() < VERIFY_REQUEST_COOLDOWN_MS) return;
  await sendVerificationCode(user, now);
}

/**
 * Check a 6-digit code. Right: the email is verified and the user is signed
 * in on their side (the code proves the inbox; the password was set a
 * moment ago in the same sign-up). Wrong, expired, used, unknown email or
 * the other side: one and the same answer, so nothing leaks. Five wrong
 * guesses kill the code; the address is limited across codes too.
 */
export async function verifyEmailCode(input: VerifyEmailCodeInput, now = new Date()): Promise<IssuedSession> {
  const invalid = badRequest("That code is not right or has expired. Check the newest email, or send a new code.");
  const emailKey = subjectHash(input.email);
  const limited = await peek(VERIFY_CODE_EMAIL_LIMIT, emailKey);
  if (!limited.allowed) throw tooManyRequests(limited.retryAfterMs, "Too many tries. Wait a few minutes, then send a new code.");
  await hit(VERIFY_CODE_EMAIL_LIMIT, emailKey);

  const user = await repo.findUserByEmail(input.email);
  if (!user || user.role !== input.role || user.emailVerifiedAt || user.managedAt) throw invalid;
  const latest = await repo.findLatestEmailVerificationToken(user.id);
  if (!latest || latest.usedAt || latest.expiresAt.getTime() <= now.getTime() || latest.attempts >= EMAIL_CODE_MAX_ATTEMPTS) {
    throw invalid;
  }

  if (!sameHash(latest.tokenHash, hashEmailCode(user.id, input.code))) {
    const attempts = await repo.addEmailVerificationAttempt(latest.id);
    if (attempts !== null && attempts >= EMAIL_CODE_MAX_ATTEMPTS) {
      await repo.markEmailVerificationTokenUsed(latest.id);
    }
    throw invalid;
  }

  // Right code: use it exactly once (a double submit cannot sign in twice).
  if (!(await repo.markEmailVerificationTokenUsed(latest.id))) throw invalid;
  await repo.markUserEmailVerified(user.id, now);
  if (user.suspendedAt) throw suspendedError();
  return issueTokens({ ...user, emailVerifiedAt: now });
}

/**
 * Failed-login limits (password guessing). Counted per email from one IP
 * (tight), and per email from anywhere (looser, so an attacker spreading
 * guesses over many IPs is still stopped without letting one stranger lock
 * a user out for long). Emails are hashed before they become counter keys.
 */
export const LOGIN_FAILURE_LIMITS = {
  emailAndIp: { name: "login-fail:email-ip", max: 5, windowMs: 15 * 60_000 },
  email: { name: "login-fail:email", max: 20, windowMs: 60 * 60_000 },
} satisfies Record<string, Limit>;

const LOCKED_MESSAGE = "Too many failed attempts. Wait a few minutes, or reset your password.";

/** Checked for unknown emails too, so the response time does not reveal whether an account exists. */
const DUMMY_PASSWORD_HASH = ["scrypt", "00".repeat(16), "00".repeat(64)].join("$");

export async function login(input: LoginInput, clientIp: string, now = new Date()): Promise<IssuedSession> {
  const emailKey = subjectHash(input.email);
  const pairKey = `${emailKey}:${clientIp}`;
  const checks: [Limit, string][] = [
    [LOGIN_FAILURE_LIMITS.emailAndIp, pairKey],
    [LOGIN_FAILURE_LIMITS.email, emailKey],
  ];
  for (const [limit, subject] of checks) {
    const state = await peek(limit, subject);
    if (!state.allowed) throw tooManyRequests(state.retryAfterMs, LOCKED_MESSAGE);
  }

  const user = await repo.findUserByEmail(input.email);
  const passwordOk = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
  // Same message for "no such user" and "wrong password", so an attacker
  // cannot use this endpoint to find out which emails are registered.
  // A Muhrak-managed manufacturer never signs in (its hash matches nothing anyway): same answer.
  if (!user || !passwordOk || user.managedAt) {
    for (const [limit, subject] of checks) await hit(limit, subject);
    throw unauthorized("Email or password is incorrect");
  }
  // Buyer, seller and admin are separate sides: an account logs in only on its own.
  if (user.role !== input.role) {
    await reset(LOGIN_FAILURE_LIMITS.emailAndIp, pairKey);
    throw forbidden(WRONG_SIDE_MESSAGE[user.role]);
  }
  if (user.role === "admin") {
    // The failure count is cleared only after the second factor too, so a
    // known password cannot be used to guess codes without limit.
    await checkAdminCode(user, input.totpCode, now, checks);
  }
  await reset(LOGIN_FAILURE_LIMITS.emailAndIp, pairKey);
  // Checked only after the password is right, so they tell a stranger nothing.
  if (user.suspendedAt) throw suspendedError();
  if (!user.emailVerifiedAt) {
    throw emailNotVerified("Verify your email first. Enter the code we sent you, or ask for a new one.");
  }
  return issueTokens(user);
}

/**
 * Two-factor login for admins (22 Nov 2026): after the right password, the
 * 6-digit code from the authenticator app. A wrong or reused code counts as
 * a failed login (same limits as a wrong password). Each code works once.
 */
async function checkAdminCode(user: UserRow, code: string | undefined, now: Date, checks: [Limit, string][]): Promise<void> {
  const key = user.totpSecret ? openTotpKey(user.totpSecret) : null;
  if (!key) {
    logger.warn({ userId: user.id }, user.totpSecret ? "Admin authenticator key cannot be read (JWT_SECRET changed?)" : "Admin has no authenticator key");
    throw new AppError(403, TWO_FACTOR_NOT_SET_UP, "Two-factor login is not set up for this admin. Set it up on the server with: pnpm admin 2fa");
  }
  if (!code) {
    throw new AppError(401, TWO_FACTOR_REQUIRED, "Enter the 6-digit code from your authenticator app.");
  }
  const step = matchTotp(key, code, now, user.totpLastStep ?? null);
  if (step === null || !(await repo.useTotpStep(user.id, step))) {
    for (const [limit, subject] of checks) await hit(limit, subject);
    logger.info({ userId: user.id }, "Admin two-factor code refused");
    throw new AppError(401, TWO_FACTOR_INVALID, "That code is not right. Enter the newest code from your authenticator app.");
  }
}

/** 403 for a suspended account (only after the right password or code, so it reveals nothing to a stranger). */
function suspendedError(): AppError {
  return new AppError(403, ACCOUNT_SUSPENDED, "This account is suspended. Check your email for the reason, or contact Muhrak.");
}

const WRONG_SIDE_MESSAGE: Record<Role, string> = {
  buyer: "This is a buyer account. Log in on the buyer side.",
  seller: "This is a seller account. Log in on the seller side.",
  admin: "This is an admin account. Log in on the admin app.",
};

/**
 * Exchange a refresh token for a new pair. Each refresh token works once.
 * If a token that was already used shows up again, it may have been stolen,
 * so every session for that user is signed out.
 */
export async function refresh(refreshToken: string, side: Role): Promise<IssuedSession> {
  const stored = await repo.findRefreshTokenByHash(hashRefreshToken(refreshToken));
  if (!stored) {
    throw unauthorized("Session is not valid");
  }
  if (stored.revokedAt) {
    await endAllSessions(stored.userId);
    throw unauthorized("Session is not valid");
  }
  if (stored.expiresAt.getTime() <= Date.now()) {
    throw unauthorized("Session has expired");
  }
  const revokedByThisCall = await repo.revokeRefreshToken(stored.id);
  if (!revokedByThisCall) {
    throw unauthorized("Session is not valid");
  }
  const user = await repo.findUserById(stored.userId);
  // A session only ever works on its own side (buyer, seller, admin), only for a verified email, never for a suspended account.
  if (!user || user.role !== side || !user.emailVerifiedAt || user.suspendedAt) {
    throw unauthorized("Session is not valid");
  }
  // Admin sessions also end a fixed time after login, however often they refresh.
  if (user.role === "admin" && sessionExpiry("admin", stored.sessionStartedAt).getTime() <= Date.now()) {
    throw unauthorized("Session has expired");
  }
  return issueTokens(user, stored.sessionStartedAt);
}

export async function logout(refreshToken: string): Promise<void> {
  const stored = await repo.findRefreshTokenByHash(hashRefreshToken(refreshToken));
  if (stored) {
    await repo.revokeRefreshToken(stored.id);
  }
}

// ---------------------------------------------------------------- seller kind (6 Dec 2026)

/** For other modules: the kind of each seller account among `ids` (anyone else is not in the map). */
export async function getSellerKinds(ids: string[]): Promise<Map<string, SellerKind>> {
  const rows = await repo.findSellerKinds([...new Set(ids)]);
  return new Map(rows.map((row) => [row.id, row.sellerKind]));
}

/**
 * True only for a manufacturer account. The server-side gate for what a
 * manufacturer may not do (quotations, Garage replies, orders).
 */
export async function isManufacturer(userId: string): Promise<boolean> {
  return (await getSellerKinds([userId])).get(userId) === "manufacturer";
}

/** Every manufacturer account (the Sellers directory filter). */
export function listManufacturerIds(): Promise<string[]> {
  return repo.findManufacturerIds();
}

/** For other modules: where to send admin alerts (every admin account). */
export function getAdminContacts(): Promise<{ email: string; fullName: string }[]> {
  return repo.findAdmins();
}

/** For other modules: public details of several users (e.g. sellers in the admin queue). */
export async function getUsersByIds(ids: string[]): Promise<PublicUser[]> {
  return (await repo.findUsersByIds([...new Set(ids)])).map(toPublicUser);
}

/**
 * Create an admin, or set a new password for an existing admin, from the
 * command line (scripts/admin.ts). There is no admin sign-up endpoint.
 * A new password signs out every session of that admin.
 */
export async function upsertAdminAccount(input: { email: string; fullName: string; password: string }): Promise<"created" | "updated"> {
  const existing = await repo.findUserByEmail(input.email);
  if (existing && existing.role !== "admin") {
    throw conflict("This email belongs to a buyer or seller account. Use a different email for the admin.");
  }
  const passwordHash = await hashPassword(input.password);
  if (existing) {
    await repo.updateUserPassword(existing.id, passwordHash);
    await repo.markUserEmailVerified(existing.id);
    await endAllSessions(existing.id);
    return "updated";
  }
  // Admins are created by the developer on the server: verified from the start.
  await repo.insertUser({ email: input.email, passwordHash, fullName: input.fullName, role: "admin", emailVerifiedAt: new Date() });
  return "created";
}

/**
 * Move an admin to another email, from the command line only
 * (scripts/admin.ts change-email). Same account, password and audit history;
 * every session of that admin is signed out. Only for admin accounts, and
 * never onto an email that another account uses.
 */
export async function changeAdminEmail(input: { currentEmail: string; newEmail: string }): Promise<void> {
  const admin = await repo.findUserByEmail(input.currentEmail);
  if (!admin || admin.role !== "admin") {
    throw notFound("No admin account has this email. Nothing was changed.");
  }
  if (input.newEmail === input.currentEmail) {
    throw badRequest("The new email is the same as the current one. Nothing was changed.");
  }
  if (await repo.findUserByEmail(input.newEmail)) {
    throw conflict("Another account already uses the new email. Nothing was changed.");
  }
  await repo.updateUserEmail(admin.id, input.newEmail);
  await repo.markUserEmailVerified(admin.id);
  await endAllSessions(admin.id);
}

/**
 * Two-factor setup, from the command line only (`pnpm admin 2fa`). Step 1
 * makes a new key and shows it; nothing is saved yet.
 */
export async function startAdminTwoFactorSetup(email: string): Promise<{ key: string; uri: string }> {
  const admin = await repo.findUserByEmail(email);
  if (!admin || admin.role !== "admin") throw notFound("No admin account has this email. Nothing was changed.");
  const key = generateTotpKey();
  return { key: base32Encode(key), uri: otpauthUri(key, admin.email) };
}

/**
 * Step 2: the admin types a code from the app; only a right code saves the
 * key (so a mistyped key cannot lock the admin out). Replaces any older
 * key and signs that admin out everywhere.
 */
export async function confirmAdminTwoFactorSetup(input: { email: string; key: string; code: string }, now = new Date()): Promise<void> {
  const admin = await repo.findUserByEmail(input.email);
  if (!admin || admin.role !== "admin") throw notFound("No admin account has this email. Nothing was changed.");
  const key = base32Decode(input.key);
  if (matchTotp(key, input.code.replace(/\s+/g, ""), now, null) === null) {
    throw badRequest("That code does not match. Check the phone's clock and try again. Nothing was changed.");
  }
  await repo.setUserTotpSecret(admin.id, sealTotpKey(key));
  await endAllSessions(admin.id);
}

// ---------------------------------------------------------------- password confirmation

/**
 * Wrong password confirmations per user before a 15-minute lock. Every
 * attempt is counted BEFORE the check (a burst of parallel guesses cannot
 * slip past the limit); a right password clears the count.
 */
export const PASSWORD_CONFIRM_LIMIT: Limit = { name: "confirm-password:user", max: 5, windowMs: 15 * 60_000 };

/**
 * Ask a signed-in user for their password again before a sensitive action
 * (maintenance mode). Proves the person at the keyboard, not just a token,
 * is the account owner. Answers 403 `password_incorrect` (not 401: the
 * session itself is fine, and a 401 would make the web app refresh and
 * resend the wrong password).
 */
export async function confirmPassword(userId: string, password: string, role: Role): Promise<void> {
  const attempt = await hit(PASSWORD_CONFIRM_LIMIT, userId);
  if (!attempt.allowed) {
    logger.warn({ userId }, "Password confirmation locked after repeated wrong passwords");
    throw tooManyRequests(attempt.retryAfterMs, "Too many wrong passwords. Wait 15 minutes and try again.");
  }
  const user = await repo.findUserById(userId);
  const passwordOk = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
  if (!user || user.role !== role || !passwordOk) {
    logger.info({ userId }, "Password confirmation refused");
    throw new AppError(403, PASSWORD_INCORRECT, "That password is not correct.");
  }
  await reset(PASSWORD_CONFIRM_LIMIT, userId);
}

// ---------------------------------------------------------------- account settings (buyer and seller)

/** Buyers and sellers only; admins are managed from the command line. */
function isMarketSide(role: Role): role is "buyer" | "seller" {
  return role === "buyer" || role === "seller";
}

/** Change the account's name. Only the signed-in user, on their own side. */
export async function updateProfile(userId: string, role: Role, input: UpdateProfileInput): Promise<PublicUser> {
  if (!isMarketSide(role)) throw forbidden();
  const user = await repo.findUserById(userId);
  if (!user || user.role !== role) throw notFound("User not found");
  if (user.fullName === input.fullName) return toPublicUser(user);
  const updated = await repo.updateUserFullName(userId, input.fullName);
  if (!updated) throw notFound("User not found");
  return toPublicUser(updated);
}

// ---------------------------------------------------------------- buyer's delivery addresses (10 Dec 2026)

/** The buyer's saved addresses (up to ADDRESS_LIMIT), the default first. Buyers only, their own. */
export async function listAddresses(userId: string, role: Role): Promise<AddressListResponse> {
  if (role !== "buyer") throw forbidden();
  const [rows, verified] = await Promise.all([repo.listBuyerAddresses(userId), repo.listVerifiedPhones(userId)]);
  return { items: rows.map((row) => toAddress(row, verified.has(row.phone))), limit: ADDRESS_LIMIT, verificationRequired: phoneVerificationRequired() };
}

/** Add an address. The first one becomes the default. Refused (409) once the buyer has ADDRESS_LIMIT. */
export async function createAddress(userId: string, role: Role, input: AddressInput, now = new Date()): Promise<Address> {
  if (role !== "buyer") throw forbidden();
  await requireBuyer(userId);
  await requireVerifiedPhone(userId, input.phone);
  const row = await repo.withBuyerAddressLock(userId, async (tx) => {
    const existing = await repo.listBuyerAddresses(userId, tx);
    if (existing.length >= ADDRESS_LIMIT) throw new AppError(409, ADDRESS_LIMIT_REACHED, `You can save up to ${ADDRESS_LIMIT} addresses. Remove one to add another.`);
    return repo.insertBuyerAddress(tx, userId, addressValues(input), existing.length === 0, now);
  });
  return toAddress(row, await repo.isPhoneVerified(userId, row.phone));
}

export async function updateAddress(userId: string, role: Role, id: string, input: AddressInput, now = new Date()): Promise<Address> {
  if (role !== "buyer") throw forbidden();
  if (!(await repo.findBuyerAddress(userId, id))) throw notFound("Address not found");
  await requireVerifiedPhone(userId, input.phone);
  const row = await repo.withBuyerAddressLock(userId, (tx) => repo.updateBuyerAddress(tx, userId, id, addressValues(input), now));
  if (!row) throw notFound("Address not found");
  return toAddress(row, await repo.isPhoneVerified(userId, row.phone));
}

/** Make one of the buyer's addresses the default (the one picked first at checkout). */
export async function setDefaultAddress(userId: string, role: Role, id: string, now = new Date()): Promise<Address> {
  if (role !== "buyer") throw forbidden();
  const row = await repo.withBuyerAddressLock(userId, async (tx) => {
    if (!(await repo.findBuyerAddress(userId, id, tx))) return undefined;
    await repo.setDefaultBuyerAddress(tx, userId, id, now);
    return repo.findBuyerAddress(userId, id, tx);
  });
  if (!row) throw notFound("Address not found");
  return toAddress(row, await repo.isPhoneVerified(userId, row.phone));
}

/**
 * Remove an address (a preference, not a business record: orders keep their
 * own copy). Removing the default makes the oldest remaining one the default.
 */
export async function deleteAddress(userId: string, role: Role, id: string, now = new Date()): Promise<void> {
  if (role !== "buyer") throw forbidden();
  const removed = await repo.withBuyerAddressLock(userId, async (tx) => {
    const row = await repo.findBuyerAddress(userId, id, tx);
    if (!row) return false;
    await repo.deleteBuyerAddress(tx, userId, id);
    if (row.isDefault) {
      const [next] = await repo.listBuyerAddresses(userId, tx);
      if (next) await repo.setDefaultBuyerAddress(tx, userId, next.id, now);
    }
    return true;
  });
  if (!removed) throw notFound("Address not found");
}

/**
 * For the order module: one of the buyer's own saved addresses, as the
 * delivery lines an order copies. Null when the id is not this buyer's.
 */
export type AddressForOrder =
  | { status: "ok"; delivery: { recipientName: string; phone: string; addressLine: string; notes: string | null } }
  | { status: "phone_not_verified" };

export async function getAddressForOrder(userId: string, id: string): Promise<AddressForOrder | null> {
  const row = await repo.findBuyerAddress(userId, id);
  if (!row) return null;
  // Its mobile must be verified (when verification is on), like when the address is saved.
  if (phoneVerificationRequired() && !(await repo.isPhoneVerified(userId, row.phone))) return { status: "phone_not_verified" };
  const governorate = omanGovernorateSchema.safeParse(row.governorate);
  return { status: "ok", delivery: {
    recipientName: row.recipientName,
    phone: formatOmanMobile(row.phone),
    addressLine: [row.building, row.way, row.area, row.wilayat, governorate.success ? governorateName(governorate.data) : row.governorate].filter(Boolean).join(", "),
    notes: row.landmark,
  } };
}

/** An address can be saved only with a mobile this buyer verified by SMS code (when verification is on). */
async function requireVerifiedPhone(userId: string, phone: string): Promise<void> {
  if (!phoneVerificationRequired()) return;
  if (!(await repo.isPhoneVerified(userId, phone))) throw new AppError(400, PHONE_NOT_VERIFIED, "Verify this mobile number with the SMS code before saving the address.");
}

async function requireBuyer(userId: string): Promise<void> {
  const user = await repo.findUserById(userId);
  if (!user || user.role !== "buyer") throw notFound("User not found");
}

function addressValues(input: AddressInput): repo.AddressValues {
  return {
    label: input.label ?? null,
    recipientName: input.recipientName,
    phone: input.phone,
    governorate: input.governorate,
    wilayat: input.wilayat,
    area: input.area,
    way: input.way ?? null,
    building: input.building,
    landmark: input.landmark ?? null,
  };
}

function toAddress(row: BuyerDeliveryAddressRow, phoneVerified: boolean): Address {
  return {
    id: row.id,
    label: row.label,
    recipientName: row.recipientName,
    phone: row.phone,
    governorate: omanGovernorateSchema.parse(row.governorate),
    wilayat: row.wilayat,
    area: row.area,
    way: row.way,
    building: row.building,
    landmark: row.landmark,
    isDefault: row.isDefault,
    phoneVerified,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Change the password from account settings:
 * - the current password is checked (5 wrong tries per 15 minutes, shared
 *   with the other password confirmations, then locked);
 * - every session of the account is signed out (a thief with an old
 *   session loses it), and this device gets a new session;
 * - the owner is emailed, with a reset link in case it was not them.
 */
export async function changePassword(userId: string, role: Role, input: ChangePasswordInput, now = new Date()): Promise<IssuedSession> {
  if (!isMarketSide(role) || input.role !== role) throw forbidden();
  await confirmPassword(userId, input.currentPassword, role);
  const user = await repo.findUserById(userId);
  if (!user || user.role !== role) throw notFound("User not found");
  await repo.updateUserPassword(userId, await hashPassword(input.newPassword));
  await endAllSessions(userId);
  logger.info({ userId }, "Password changed from account settings; all sessions signed out");
  try {
    await sendPasswordChangedEmail({
      side: user.role,
      to: user.email,
      fullName: user.fullName,
      resetUrl: `${env.WEB_APP_URL}/${role}/login`,
      dedupeKey: `${userId}-${now.getTime()}`,
    });
  } catch (err) {
    // The password is changed either way; the alert is best effort.
    logger.error({ err, userId }, "Could not queue the password-changed email");
  }
  return issueTokens(user);
}

/** End every session of the account (this device too). */
export async function signOutEverywhere(userId: string, role: Role): Promise<void> {
  if (!isMarketSide(role)) throw forbidden();
  await endAllSessions(userId);
  logger.info({ userId }, "Signed out of every device");
}

export async function getCurrentUser(userId: string): Promise<PublicUser> {
  const user = await repo.findUserById(userId);
  if (!user) {
    throw notFound("User not found");
  }
  return toPublicUser(user);
}

// ---------------------------------------------------------------- password reset

/** A new reset email is not sent if the previous one went out less than this long ago. */
export const RESET_REQUEST_COOLDOWN_MS = 60_000;

/** Where the reset link opens. Admins never get one (their passwords are reset from the command line). */
const RESET_PAGE_BY_ROLE: Record<Role, string> = {
  buyer: "/buyer/reset-password",
  seller: "/seller/reset-password",
  admin: "/buyer/reset-password",
};

/**
 * Start a password reset. The caller always gets the same answer, whether
 * or not the email has an account, so this cannot be used to find out who
 * is registered. Only the newest link works; older unused links are cancelled.
 */
/** At most this many reset emails per address per hour, however many IPs ask (inbox flooding). */
export const RESET_EMAIL_LIMIT: Limit = { name: "forgot:email", max: 5, windowMs: 60 * 60_000 };

export async function requestPasswordReset(email: string, now = new Date()): Promise<void> {
  if (!(await hit(RESET_EMAIL_LIMIT, subjectHash(email))).allowed) {
    return;
  }
  const user = await repo.findUserByEmail(email);
  // Admin passwords are reset only from the command line (scripts/admin.ts),
  // so a stolen inbox is not enough to take over an admin account.
  // Nor a Muhrak-managed manufacturer (no inbox, no sign-in).
  if (!user || user.role === "admin" || user.managedAt) {
    return;
  }

  const latest = await repo.findLatestPasswordResetToken(user.id);
  if (latest && !latest.usedAt && now.getTime() - latest.createdAt.getTime() < RESET_REQUEST_COOLDOWN_MS) {
    // A link was sent moments ago. Do not flood the inbox; the earlier email is still valid.
    return;
  }

  await repo.invalidatePasswordResetTokensForUser(user.id);
  const token = generateOneTimeToken();
  const tokenHash = hashOneTimeToken(token);
  await repo.insertPasswordResetToken({
    userId: user.id,
    tokenHash,
    expiresAt: new Date(now.getTime() + env.PASSWORD_RESET_TTL_MINUTES * 60_000),
  });

  const resetUrl = `${env.WEB_APP_URL}${RESET_PAGE_BY_ROLE[user.role]}?token=${encodeURIComponent(token)}`;
  try {
    await sendPasswordResetEmail({
      side: user.role,
      to: user.email,
      fullName: user.fullName,
      resetUrl,
      expiresInMinutes: env.PASSWORD_RESET_TTL_MINUTES,
      dedupeKey: tokenHash.slice(0, 32),
    });
  } catch (err) {
    // The queue is down. Cancel the link nobody will receive and report a server error.
    await repo.invalidatePasswordResetTokensForUser(user.id);
    logger.error({ err }, "Could not queue password reset email");
    throw err;
  }
}

/**
 * Set a new password from a reset link. The link works once. Every existing
 * session is signed out, so whoever had the old password loses access.
 */
export async function resetPassword(input: ResetPasswordInput, now = new Date()): Promise<void> {
  const stored = await repo.findPasswordResetTokenByHash(hashOneTimeToken(input.token));
  const invalid = badRequest("This reset link is not valid or has expired. Request a new one.");
  if (!stored || stored.usedAt || stored.expiresAt.getTime() <= now.getTime()) {
    throw invalid;
  }
  if (!(await repo.markPasswordResetTokenUsed(stored.id))) {
    throw invalid;
  }
  await repo.updateUserPassword(stored.userId, await hashPassword(input.password));
  // The link reached this inbox, which proves the user owns the email, so
  // verify it too. This is also how the real owner takes back an email that
  // someone else signed up with (that account could never sign in).
  await repo.markUserEmailVerified(stored.userId, now);
  await repo.invalidateEmailVerificationTokensForUser(stored.userId);
  await endAllSessions(stored.userId);
}
