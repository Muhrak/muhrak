import { and, desc, eq, getTableColumns, gte, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "../../db/client";
import {
  buyerDeliveryAddresses,
  buyerVerifiedPhones,
  phoneVerificationSends,
  emailVerificationTokens,
  passwordResetTokens,
  refreshTokens,
  users,
  type BuyerDeliveryAddressRow,
  type EmailVerificationTokenRow,
  type NewUserRow,
  type PasswordResetTokenRow,
  type RefreshTokenRow,
  type UserRow,
} from "../../db/schema";

/**
 * Repository layer: database queries only. No business rules here.
 * If you are writing an `if` about what a user is allowed to do, it belongs
 * in auth.service.ts.
 */

export async function findUserByEmail(email: string): Promise<UserRow | undefined> {
  const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return rows[0];
}

export async function findUserById(id: string): Promise<UserRow | undefined> {
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return rows[0];
}

export async function findUsersByIds(ids: string[]): Promise<UserRow[]> {
  if (ids.length === 0) return [];
  return db.select().from(users).where(inArray(users.id, ids));
}

export async function insertUser(values: NewUserRow): Promise<UserRow> {
  const rows = await db.insert(users).values(values).returning();
  const row = rows[0];
  if (!row) {
    throw new Error("Insert into users returned no row");
  }
  return row;
}

export async function insertRefreshToken(values: {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  sessionStartedAt: Date;
}): Promise<void> {
  await db.insert(refreshTokens).values(values);
}

export async function findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenRow | undefined> {
  const rows = await db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, tokenHash))
    .limit(1);
  return rows[0];
}

/**
 * Mark one token as used. Returns true only if THIS call revoked it, so two
 * requests racing with the same token cannot both succeed.
 */
export async function revokeRefreshToken(id: string): Promise<boolean> {
  const rows = await db
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(refreshTokens.id, id), isNull(refreshTokens.revokedAt)))
    .returning({ id: refreshTokens.id });
  return rows.length === 1;
}

/** Every session of the user ends: refresh tokens revoked, and access tokens issued until now refused. */
export async function revokeAllRefreshTokensForUser(userId: string): Promise<void> {
  await db.transaction((tx) => revokeAllRefreshTokensForUserTx(tx, userId));
}

export async function findUserByGoogleSub(googleSub: string): Promise<UserRow | undefined> {
  const rows = await db.select().from(users).where(eq(users.googleSub, googleSub)).limit(1);
  return rows[0];
}

/**
 * Link a Google account to a user that has none yet (conditional: a second
 * link at the same moment changes nothing and returns undefined). `extra`
 * may verify the email and replace the password in the same write.
 */
export async function linkGoogleAccount(
  userId: string,
  googleSub: string,
  extra: { emailVerifiedAt?: Date; passwordHash?: string } = {},
): Promise<UserRow | undefined> {
  const rows = await db
    .update(users)
    .set({ googleSub, ...extra, updatedAt: new Date() })
    .where(and(eq(users.id, userId), isNull(users.googleSub)))
    .returning();
  return rows[0];
}

export async function updateUserEmail(userId: string, email: string): Promise<void> {
  await db.update(users).set({ email, updatedAt: new Date() }).where(eq(users.id, userId));
}

export async function updateUserFullName(userId: string, fullName: string): Promise<UserRow | undefined> {
  const rows = await db.update(users).set({ fullName, updatedAt: new Date() }).where(eq(users.id, userId)).returning();
  return rows[0];
}

export async function updateUserPassword(userId: string, passwordHash: string): Promise<void> {
  await db.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, userId));
}

// ---------------------------------------------------------------- password reset

export async function insertPasswordResetToken(values: {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}): Promise<void> {
  await db.insert(passwordResetTokens).values(values);
}

export async function findLatestPasswordResetToken(userId: string): Promise<PasswordResetTokenRow | undefined> {
  const rows = await db
    .select()
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.userId, userId))
    .orderBy(desc(passwordResetTokens.createdAt))
    .limit(1);
  return rows[0];
}

export async function findPasswordResetTokenByHash(tokenHash: string): Promise<PasswordResetTokenRow | undefined> {
  const rows = await db
    .select()
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.tokenHash, tokenHash))
    .limit(1);
  return rows[0];
}

/** Mark one token as used. Returns true only if THIS call used it, so a link cannot be used twice. */
export async function markPasswordResetTokenUsed(id: string): Promise<boolean> {
  const rows = await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(passwordResetTokens.id, id), isNull(passwordResetTokens.usedAt)))
    .returning({ id: passwordResetTokens.id });
  return rows.length === 1;
}

/** Cancel every unused link for a user, so only the newest email works. */
export async function invalidatePasswordResetTokensForUser(userId: string): Promise<void> {
  await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.usedAt)));
}

// ---------------------------------------------------------------- email verification

/** Set the verified time once; returns true only if THIS call verified the user. */
export async function markUserEmailVerified(userId: string, at = new Date()): Promise<boolean> {
  const rows = await db
    .update(users)
    .set({ emailVerifiedAt: at, updatedAt: at })
    .where(and(eq(users.id, userId), isNull(users.emailVerifiedAt)))
    .returning({ id: users.id });
  return rows.length === 1;
}

export async function insertEmailVerificationToken(values: { userId: string; tokenHash: string; expiresAt: Date }): Promise<void> {
  await db.insert(emailVerificationTokens).values(values);
}

export async function findLatestEmailVerificationToken(userId: string): Promise<EmailVerificationTokenRow | undefined> {
  const rows = await db
    .select()
    .from(emailVerificationTokens)
    .where(eq(emailVerificationTokens.userId, userId))
    .orderBy(desc(emailVerificationTokens.createdAt))
    .limit(1);
  return rows[0];
}

/**
 * Count one wrong guess, only while the code is unused. Returns the new count,
 * or null if the code was already used (or used up) by another request.
 */
export async function addEmailVerificationAttempt(id: string): Promise<number | null> {
  const rows = await db
    .update(emailVerificationTokens)
    .set({ attempts: sql`${emailVerificationTokens.attempts} + 1` })
    .where(and(eq(emailVerificationTokens.id, id), isNull(emailVerificationTokens.usedAt)))
    .returning({ attempts: emailVerificationTokens.attempts });
  return rows[0]?.attempts ?? null;
}

/** Mark one code as used. Returns true only if THIS call used it, so a code cannot be used twice. */
export async function markEmailVerificationTokenUsed(id: string): Promise<boolean> {
  const rows = await db
    .update(emailVerificationTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(emailVerificationTokens.id, id), isNull(emailVerificationTokens.usedAt)))
    .returning({ id: emailVerificationTokens.id });
  return rows.length === 1;
}

/** Cancel every unused code for a user, so only the newest email works. */
export async function invalidateEmailVerificationTokensForUser(userId: string): Promise<void> {
  await db
    .update(emailVerificationTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(emailVerificationTokens.userId, userId), isNull(emailVerificationTokens.usedAt)));
}

/** Save an admin's (encrypted) authenticator key; the step count starts again. */
export async function setUserTotpSecret(userId: string, sealedKey: string): Promise<void> {
  await db.update(users).set({ totpSecret: sealedKey, totpLastStep: null, updatedAt: new Date() }).where(eq(users.id, userId));
}

/**
 * Record the time step of an accepted code. Returns true only if the step
 * is newer than the last accepted one (checked in the same statement), so
 * two logins racing with the same code cannot both pass.
 */
export async function useTotpStep(userId: string, step: number): Promise<boolean> {
  const rows = await db
    .update(users)
    .set({ totpLastStep: step })
    .where(and(eq(users.id, userId), sql`(${users.totpLastStep} is null or ${users.totpLastStep} < ${step})`))
    .returning({ id: users.id });
  return rows.length === 1;
}

/** Every admin account's email and name (for alerts such as a reported problem). */
export async function findAdmins(): Promise<{ email: string; fullName: string }[]> {
  return db.select({ email: users.email, fullName: users.fullName }).from(users).where(eq(users.role, "admin"));
}

// ---------------------------------------------------------------- admin "Users" (29 Nov 2026)

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(work);
}

/** Lock one buyer or seller row for a status change. */
export async function lockMarketUser(tx: Tx, userId: string): Promise<UserRow | undefined> {
  const rows = await tx
    .select()
    .from(users)
    // Not a Muhrak-managed manufacturer: those have no inbox, sessions or suspension emails.
    .where(and(eq(users.id, userId), inArray(users.role, ["buyer", "seller"]), isNull(users.managedAt)))
    .for("update");
  return rows[0];
}

export async function setSuspension(tx: Tx, userId: string, values: { suspendedAt: Date | null; suspendedReason: string | null; suspendedBy: string | null }): Promise<UserRow> {
  const rows = await tx.update(users).set({ ...values, updatedAt: new Date() }).where(eq(users.id, userId)).returning();
  return rows[0]!;
}

export async function revokeAllRefreshTokensForUserTx(tx: Tx, userId: string): Promise<void> {
  const now = new Date();
  await tx
    .update(refreshTokens)
    .set({ revokedAt: now })
    .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
  await tx.update(users).set({ sessionsValidAfter: now }).where(eq(users.id, userId));
}

export interface UserListFilter {
  /** LIKE pattern (wildcards already escaped) on email or name. */
  pattern?: string;
  role?: "buyer" | "seller";
  status?: "active" | "unverified" | "suspended";
}

function userListWhere(filter: UserListFilter) {
  return and(
    filter.role ? eq(users.role, filter.role) : inArray(users.role, ["buyer", "seller"]),
    // Muhrak-managed manufacturers are listed under Manufacturers, not Users (11 Dec 2026).
    isNull(users.managedAt),
    filter.pattern ? or(ilike(users.email, filter.pattern), ilike(users.fullName, filter.pattern)) : undefined,
    filter.status === "suspended"
      ? isNotNull(users.suspendedAt)
      : filter.status === "unverified"
        ? and(isNull(users.suspendedAt), isNull(users.emailVerifiedAt))
        : filter.status === "active"
          ? and(isNull(users.suspendedAt), isNotNull(users.emailVerifiedAt))
          : undefined,
  );
}

/**
 * One page, newest first (users_created_idx). The cursor carries the
 * database's own text of created_at, so microseconds are not lost.
 */
export async function listUsersForAdmin(
  filter: UserListFilter & { cursor: { at: string; id: string } | null; limit: number },
): Promise<(UserRow & { createdAtKey: string })[]> {
  return db
    .select({ ...getTableColumns(users), createdAtKey: sql<string>`${users.createdAt}::text` })
    .from(users)
    .where(and(userListWhere(filter), filter.cursor ? sql`(${users.createdAt}, ${users.id}) < (${filter.cursor.at}::timestamptz, ${filter.cursor.id}::uuid)` : undefined))
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(filter.limit);
}

export async function countUsersForAdmin(since: Date) {
  const rows = await db
    .select({
      total: sql<number>`count(*)::int`,
      buyers: sql<number>`count(*) filter (where ${users.role} = 'buyer')::int`,
      sellers: sql<number>`count(*) filter (where ${users.role} = 'seller')::int`,
      suspended: sql<number>`count(*) filter (where ${users.suspendedAt} is not null)::int`,
      unverified: sql<number>`count(*) filter (where ${users.suspendedAt} is null and ${users.emailVerifiedAt} is null)::int`,
      newThisWeek: sql<number>`count(*) filter (where ${users.createdAt} >= ${since})::int`,
    })
    .from(users)
    .where(and(inArray(users.role, ["buyer", "seller"]), isNull(users.managedAt)));
  return rows[0]!;
}

/** Newest sign-in and how many devices are signed in now. */
export async function findSessionSummary(userId: string, now: Date): Promise<{ lastSignInAt: Date | null; active: number }> {
  const rows = await db
    .select({
      last: sql<string | null>`max(${refreshTokens.sessionStartedAt})`,
      active: sql<number>`count(distinct ${refreshTokens.sessionStartedAt}) filter (where ${refreshTokens.revokedAt} is null and ${refreshTokens.expiresAt} > ${now})::int`,
    })
    .from(refreshTokens)
    .where(eq(refreshTokens.userId, userId));
  const row = rows[0];
  return { lastSignInAt: row?.last ? new Date(row.last) : null, active: row?.active ?? 0 };
}

/** Ids of suspended accounts among `ids` (all suspended accounts when `ids` is null). */
export async function findSuspendedIds(ids: string[] | null): Promise<string[]> {
  if (ids && ids.length === 0) return [];
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(isNotNull(users.suspendedAt), ids ? inArray(users.id, ids) : undefined));
  return rows.map((row) => row.id);
}

/** Is the account suspended now (primary-key read). */
/** What every signed-in request checks: suspended, and since when sessions are valid. */
export async function findAuthState(userId: string): Promise<{ suspendedAt: Date | null; sessionsValidAfter: Date | null } | undefined> {
  const rows = await db.select({ suspendedAt: users.suspendedAt, sessionsValidAfter: users.sessionsValidAfter }).from(users).where(eq(users.id, userId)).limit(1);
  return rows[0];
}

export async function findSuspendedAt(userId: string): Promise<Date | null> {
  const rows = await db.select({ at: users.suspendedAt }).from(users).where(eq(users.id, userId)).limit(1);
  return rows[0]?.at ?? null;
}

/** Ids of manufacturer accounts (6 Dec 2026): the Sellers directory filter. */
export async function findManufacturerIds(): Promise<string[]> {
  const rows = await db.select({ id: users.id }).from(users).where(eq(users.sellerKind, "manufacturer"));
  return rows.map((row) => row.id);
}

/** The kind of each seller account among `ids` (buyers and admins are left out). */
export async function findSellerKinds(ids: string[]): Promise<{ id: string; sellerKind: "seller" | "manufacturer" }[]> {
  if (ids.length === 0) return [];
  const rows = await db.select({ id: users.id, sellerKind: users.sellerKind }).from(users).where(and(inArray(users.id, ids), isNotNull(users.sellerKind)));
  return rows.flatMap((row) => (row.sellerKind ? [{ id: row.id, sellerKind: row.sellerKind }] : []));
}

// ---------------------------------------------------------------- buyer's delivery addresses (up to 3)

export type AddressValues = Pick<BuyerDeliveryAddressRow, "label" | "recipientName" | "phone" | "governorate" | "wilayat" | "area" | "way" | "building" | "landmark">;

/** The buyer's addresses: the default first, then oldest first. */
export async function listBuyerAddresses(userId: string, tx: Tx | typeof db = db): Promise<BuyerDeliveryAddressRow[]> {
  return tx
    .select()
    .from(buyerDeliveryAddresses)
    .where(eq(buyerDeliveryAddresses.userId, userId))
    .orderBy(desc(buyerDeliveryAddresses.isDefault), buyerDeliveryAddresses.createdAt, buyerDeliveryAddresses.id);
}

/** One address, only if it belongs to this buyer. */
export async function findBuyerAddress(userId: string, id: string, tx: Tx | typeof db = db): Promise<BuyerDeliveryAddressRow | undefined> {
  const rows = await tx
    .select()
    .from(buyerDeliveryAddresses)
    .where(and(eq(buyerDeliveryAddresses.id, id), eq(buyerDeliveryAddresses.userId, userId)))
    .limit(1);
  return rows[0];
}

/**
 * Runs `work` in a transaction holding a lock on the buyer's user row, so two
 * address changes of one buyer at the same moment run one after the other
 * (the limit of 3 and the single default cannot be raced).
 */
export async function withBuyerAddressLock<T>(userId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const locked = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    if (locked.length === 0) throw new Error("User row not found for address lock");
    return work(tx);
  });
}

export async function insertBuyerAddress(tx: Tx, userId: string, values: AddressValues, isDefault: boolean, now: Date): Promise<BuyerDeliveryAddressRow> {
  const rows = await tx
    .insert(buyerDeliveryAddresses)
    .values({ userId, ...values, country: "OM", isDefault, createdAt: now, updatedAt: now })
    .returning();
  const row = rows[0];
  if (!row) throw new Error("Insert into buyer_delivery_addresses returned no row");
  return row;
}

export async function updateBuyerAddress(tx: Tx, userId: string, id: string, values: AddressValues, now: Date): Promise<BuyerDeliveryAddressRow | undefined> {
  const rows = await tx
    .update(buyerDeliveryAddresses)
    .set({ ...values, updatedAt: now })
    .where(and(eq(buyerDeliveryAddresses.id, id), eq(buyerDeliveryAddresses.userId, userId)))
    .returning();
  return rows[0];
}

/** Makes `id` the buyer's only default (clears the old default first, for the unique index). */
export async function setDefaultBuyerAddress(tx: Tx, userId: string, id: string, now: Date): Promise<void> {
  await tx
    .update(buyerDeliveryAddresses)
    .set({ isDefault: false, updatedAt: now })
    .where(and(eq(buyerDeliveryAddresses.userId, userId), eq(buyerDeliveryAddresses.isDefault, true)));
  await tx
    .update(buyerDeliveryAddresses)
    .set({ isDefault: true, updatedAt: now })
    .where(and(eq(buyerDeliveryAddresses.id, id), eq(buyerDeliveryAddresses.userId, userId)));
}

export async function deleteBuyerAddress(tx: Tx, userId: string, id: string): Promise<boolean> {
  const rows = await tx
    .delete(buyerDeliveryAddresses)
    .where(and(eq(buyerDeliveryAddresses.id, id), eq(buyerDeliveryAddresses.userId, userId)))
    .returning({ id: buyerDeliveryAddresses.id });
  return rows.length > 0;
}

// ---------------------------------------------------------------- mobile verification (10 Dec 2026)

export async function listVerifiedPhones(userId: string): Promise<Set<string>> {
  const rows = await db.select({ phone: buyerVerifiedPhones.phone }).from(buyerVerifiedPhones).where(eq(buyerVerifiedPhones.userId, userId));
  return new Set(rows.map((row) => row.phone));
}

export async function isPhoneVerified(userId: string, phone: string, tx: Tx | typeof db = db): Promise<boolean> {
  const rows = await tx
    .select({ phone: buyerVerifiedPhones.phone })
    .from(buyerVerifiedPhones)
    .where(and(eq(buyerVerifiedPhones.userId, userId), eq(buyerVerifiedPhones.phone, phone)))
    .limit(1);
  return rows.length > 0;
}

export async function markPhoneVerified(userId: string, phone: string, now: Date): Promise<void> {
  await db.insert(buyerVerifiedPhones).values({ userId, phone, verifiedAt: now }).onConflictDoNothing();
}

/** Codes sent (or being sent) recently: the last one to this number from anyone, and counts for the limits. */
export async function recentSends(tx: Tx, userId: string, phone: string, dayStart: Date, monthStart: Date) {
  const counted = sql`${phoneVerificationSends.outcome} <> 'failed'`;
  const [row] = await tx
    .select({
      lastToPhone: sql<Date | null>`max(${phoneVerificationSends.createdAt}) filter (where ${phoneVerificationSends.phone} = ${phone} and ${counted})`,
      phoneToday: sql<number>`count(*) filter (where ${phoneVerificationSends.phone} = ${phone} and ${phoneVerificationSends.createdAt} >= ${dayStart} and ${counted})`.mapWith(Number),
      userToday: sql<number>`count(*) filter (where ${phoneVerificationSends.userId} = ${userId} and ${phoneVerificationSends.createdAt} >= ${dayStart} and ${counted})`.mapWith(Number),
      month: sql<number>`count(*) filter (where ${counted})`.mapWith(Number),
    })
    .from(phoneVerificationSends)
    .where(gte(phoneVerificationSends.createdAt, monthStart < dayStart ? monthStart : dayStart));
  return {
    lastToPhone: row?.lastToPhone ? new Date(row.lastToPhone) : null,
    phoneToday: row?.phoneToday ?? 0,
    userToday: row?.userToday ?? 0,
    month: row?.month ?? 0,
  };
}

export async function insertPhoneSend(tx: Tx, values: { userId: string; phone: string; provider: string; at: Date }): Promise<string> {
  const rows = await tx
    .insert(phoneVerificationSends)
    .values({ userId: values.userId, phone: values.phone, provider: values.provider, outcome: "pending", createdAt: values.at })
    .returning({ id: phoneVerificationSends.id });
  const row = rows[0];
  if (!row) throw new Error("Insert into phone_verification_sends returned no row");
  return row.id;
}

export async function setPhoneSendOutcome(id: string, outcome: "sent" | "failed"): Promise<void> {
  await db.update(phoneVerificationSends).set({ outcome }).where(eq(phoneVerificationSends.id, id));
}

// ---------------------------------------------------------------- Muhrak-managed manufacturers (11 Dec 2026)

/** A managed manufacturer account: no sign-in (see users.managed_at). */
export async function insertManagedManufacturer(tx: Tx, values: { email: string; passwordHash: string; fullName: string; at: Date }): Promise<UserRow> {
  const rows = await tx
    .insert(users)
    .values({ email: values.email, passwordHash: values.passwordHash, fullName: values.fullName, role: "seller", sellerKind: "manufacturer", managedAt: values.at, createdAt: values.at, updatedAt: values.at })
    .returning();
  return rows[0]!;
}

export async function findManagedIds(ids: string[] | null): Promise<string[]> {
  if (ids && ids.length === 0) return [];
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(isNotNull(users.managedAt), ids ? inArray(users.id, ids) : undefined));
  return rows.map((row) => row.id);
}

export async function findManaged(id: string): Promise<UserRow | undefined> {
  const rows = await db.select().from(users).where(and(eq(users.id, id), isNotNull(users.managedAt))).limit(1);
  return rows[0];
}

/** Hide (suspended_at set) or show a managed manufacturer; undefined when it is not one. */
export async function setManagedHidden(id: string, hidden: { at: Date; by: string } | null): Promise<UserRow | undefined> {
  const rows = await db
    .update(users)
    .set(hidden ? { suspendedAt: hidden.at, suspendedReason: "Hidden by Muhrak", suspendedBy: hidden.by, updatedAt: hidden.at } : { suspendedAt: null, suspendedReason: null, suspendedBy: null, updatedAt: new Date() })
    .where(and(eq(users.id, id), isNotNull(users.managedAt)))
    .returning();
  return rows[0];
}

/** The display name kept on the account (the company name). */
export async function renameManaged(tx: Tx, id: string, fullName: string): Promise<void> {
  await tx.update(users).set({ fullName, updatedAt: new Date() }).where(and(eq(users.id, id), isNotNull(users.managedAt)));
}
