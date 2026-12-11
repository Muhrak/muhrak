import { CHAT_QUEUE, CHAT_USER_ACCESS_JOB, type AdminUserListQuery, type AdminUserStats, type AccountStatus, type ReinstateUserInput, type SuspendUserInput } from "../../schemas";
import { clearAuthStateCache, forgetAuthState, getAuthState } from "./session-state";
import { env } from "../../config/env";
import type { UserRow } from "../../db/schema";
import { badRequest, conflict, notFound } from "../../shared/errors";
import { enqueueJob, wakeWorker } from "../../shared/jobs";
import { logger } from "../../shared/logger";
import { recordAudit } from "../audit";
import { sendAccountReinstatedEmail, sendAccountSuspendedEmail } from "../notification";
import * as repo from "./auth.repository";
import { confirmPassword, requestPasswordReset } from "./auth.service";

/**
 * Admin "Users" (29 Nov 2026): account management for buyers and sellers.
 *
 * Rules:
 * - Only buyer and seller accounts; admins are never listed or changed here.
 * - Suspend and reinstate ask for the admin's password again (a stolen
 *   admin session alone cannot lock people out), need a reason, and are
 *   written in ONE transaction with the audit row and the user's email.
 * - Suspending signs the account out everywhere at once: its refresh tokens
 *   are revoked, and every request with a still-valid access token is
 *   refused (requireAuth asks `isUserSuspended`).
 * - A suspended seller is hidden from buyers (the seller module leaves
 *   suspended accounts out of every public list and of new quote requests).
 * - Orders already running are not changed: the admin handles them.
 */

export interface AdminActor {
  userId: string;
  ip: string | null;
}

// ---------------------------------------------------------------- suspended check (used on every request)

/** Is this account suspended? Cached briefly (session-state.ts); one primary-key read otherwise. */
export async function isUserSuspended(userId: string, now = Date.now()): Promise<boolean> {
  return (await getAuthState(userId, now)).suspended;
}

/** Suspended accounts among `ids` (all of them when null), for the public lists. */
export async function getSuspendedUserIds(ids: string[] | null = null): Promise<Set<string>> {
  return new Set(await repo.findSuspendedIds(ids ? [...new Set(ids)] : null));
}

export function accountStatus(user: Pick<UserRow, "suspendedAt" | "emailVerifiedAt">): AccountStatus {
  if (user.suspendedAt) return "suspended";
  return user.emailVerifiedAt ? "active" : "unverified";
}

// ---------------------------------------------------------------- list and stats

function encodeCursor(row: { createdAtKey: string; id: string }): string {
  return Buffer.from(JSON.stringify([row.createdAtKey, row.id])).toString("base64url");
}

function decodeCursor(cursor: string | undefined): { at: string; id: string } | null {
  if (!cursor) return null;
  try {
    const [at, id] = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as [unknown, unknown];
    if (typeof at !== "string" || Number.isNaN(Date.parse(at.replace(" ", "T"))) || at.length > 40) throw new Error("bad");
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("bad");
    return { at, id };
  } catch {
    throw badRequest("This page link is not valid. Go back to the first page.");
  }
}

export async function listUsersForAdmin(query: AdminUserListQuery) {
  const pattern = query.q ? `%${query.q.replace(/[\\%_]/g, (char) => `\\${char}`)}%` : undefined;
  const rows = await repo.listUsersForAdmin({ pattern, role: query.role, status: query.status, cursor: decodeCursor(query.cursor), limit: query.limit + 1 });
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: page.map((row) => ({
      id: row.id,
      email: row.email,
      fullName: row.fullName,
      role: row.role as "buyer" | "seller",
      status: accountStatus(row),
      createdAt: row.createdAt.toISOString(),
      suspendedAt: row.suspendedAt?.toISOString() ?? null,
    })),
    nextCursor: rows.length > query.limit && last ? encodeCursor(last) : null,
  };
}

export async function getUserStatsForAdmin(now = new Date()): Promise<AdminUserStats> {
  return repo.countUsersForAdmin(new Date(now.getTime() - 7 * 86_400_000));
}

/** The account itself, for the admin detail page (other modules add the rest). */
export async function getUserAccountForAdmin(userId: string, now = new Date()) {
  const user = await repo.findUserById(userId);
  if (!user || (user.role !== "buyer" && user.role !== "seller") || user.managedAt) throw notFound("User not found");
  const sessions = await repo.findSessionSummary(userId, now);
  return { user, status: accountStatus(user), sessions };
}

// ---------------------------------------------------------------- actions

const LOGIN_PATH = { buyer: "/buyer/login", seller: "/seller/login" } as const;

/** Suspend a buyer or seller. Their sessions end now; they are emailed the reason. */
export async function suspendUser(actor: AdminActor, userId: string, input: SuspendUserInput, now = new Date()): Promise<void> {
  await confirmPassword(actor.userId, input.password, "admin");
  await repo.inTransaction(async (tx) => {
    const user = await repo.lockMarketUser(tx, userId);
    if (!user) throw notFound("User not found");
    if (user.suspendedAt) throw conflict("This account is already suspended.");
    await repo.setSuspension(tx, userId, { suspendedAt: now, suspendedReason: input.reason, suspendedBy: actor.userId });
    await repo.revokeAllRefreshTokensForUserTx(tx, userId);
    await recordAudit(
      { actorUserId: actor.userId, action: "user.suspended", entityType: "user", entityId: userId, details: { reason: input.reason, role: user.role }, ip: actor.ip },
      tx,
    );
    await sendAccountSuspendedEmail({ side: user.role, to: user.email, fullName: user.fullName, reason: input.reason, dedupeKey: `${userId}-${now.getTime()}` }, tx);
    // Blocked in chat too (Day 17), even with a chat token issued before.
    await enqueueJob(CHAT_QUEUE, CHAT_USER_ACCESS_JOB, { userId, active: false }, { dedupeKey: `chat-access-${userId}-${now.getTime()}`, maxAttempts: 8, tx });
  });
  wakeWorker();
  forgetAuthState(userId);
  logger.info({ userId, adminId: actor.userId }, "Account suspended by an admin");
}

/** Lift a suspension. The user can sign in again and is emailed. */
export async function reinstateUser(actor: AdminActor, userId: string, input: ReinstateUserInput, now = new Date()): Promise<void> {
  await confirmPassword(actor.userId, input.password, "admin");
  await repo.inTransaction(async (tx) => {
    const user = await repo.lockMarketUser(tx, userId);
    if (!user) throw notFound("User not found");
    if (!user.suspendedAt) throw conflict("This account is not suspended.");
    await repo.setSuspension(tx, userId, { suspendedAt: null, suspendedReason: null, suspendedBy: null });
    await recordAudit(
      { actorUserId: actor.userId, action: "user.reinstated", entityType: "user", entityId: userId, details: { reason: input.reason, role: user.role }, ip: actor.ip },
      tx,
    );
    await sendAccountReinstatedEmail(
      { side: user.role, to: user.email, fullName: user.fullName, loginUrl: `${env.WEB_APP_URL}${LOGIN_PATH[user.role as "buyer" | "seller"]}`, dedupeKey: `${userId}-${now.getTime()}` },
      tx,
    );
    await enqueueJob(CHAT_QUEUE, CHAT_USER_ACCESS_JOB, { userId, active: true }, { dedupeKey: `chat-access-${userId}-${now.getTime()}`, maxAttempts: 8, tx });
  });
  wakeWorker();
  forgetAuthState(userId);
  logger.info({ userId, adminId: actor.userId }, "Account reinstated by an admin");
}

/** End every session of the account (e.g. the user reports a lost phone). */
export async function signOutUserForAdmin(actor: AdminActor, userId: string): Promise<void> {
  await repo.inTransaction(async (tx) => {
    const user = await repo.lockMarketUser(tx, userId);
    if (!user) throw notFound("User not found");
    await repo.revokeAllRefreshTokensForUserTx(tx, userId);
    await recordAudit({ actorUserId: actor.userId, action: "user.signed_out", entityType: "user", entityId: userId, details: {}, ip: actor.ip }, tx);
  });
  forgetAuthState(userId);
}

/**
 * Email the user a password reset link (the same link "Forgot password"
 * sends; the admin never sees it or sets a password). Same per-address
 * limits as the public form.
 */
export async function sendPasswordResetForAdmin(actor: AdminActor, userId: string): Promise<void> {
  const user = await repo.findUserById(userId);
  if (!user || (user.role !== "buyer" && user.role !== "seller") || user.managedAt) throw notFound("User not found");
  if (user.suspendedAt) throw conflict("Reinstate the account before sending a reset link.");
  await requestPasswordReset(user.email);
  await recordAudit({ actorUserId: actor.userId, action: "user.password_reset_sent", entityType: "user", entityId: userId, details: {}, ip: actor.ip });
}

/** For tests: forget cached answers. */
export function clearSuspendedCache(): void {
  clearAuthStateCache();
}
