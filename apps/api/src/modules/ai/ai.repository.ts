import { and, count, eq, gte, inArray, ne, sql, sum } from "drizzle-orm";
import { db } from "../../db/client";
import { aiIdentificationPhotos, aiIdentifications, aiSettings, type AiIdentificationRow } from "../../db/schema";

/** Repository layer: database queries only. Identifications are never deleted. */

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Run `work` in a transaction holding the AI budget lock. Every new
 * identification is checked (daily limit, monthly budget) and inserted
 * inside it, one at a time, so parallel requests cannot all pass the check.
 */
export function withBudgetLock<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('muhrak.ai_budget'))`);
    return work(tx);
  });
}

export async function findById(id: string): Promise<AiIdentificationRow | undefined> {
  const rows = await db.select().from(aiIdentifications).where(eq(aiIdentifications.id, id)).limit(1);
  return rows[0];
}

export async function findByUpload(uploadId: string, ex: typeof db | Tx = db): Promise<AiIdentificationRow | undefined> {
  const rows = await ex.select().from(aiIdentifications).where(eq(aiIdentifications.uploadId, uploadId)).limit(1);
  return rows[0];
}

/** The search's photos 2-4 (upload ids, in order). */
export async function listMorePhotos(identificationId: string): Promise<string[]> {
  const rows = await db
    .select({ uploadId: aiIdentificationPhotos.uploadId })
    .from(aiIdentificationPhotos)
    .where(eq(aiIdentificationPhotos.identificationId, identificationId))
    .orderBy(aiIdentificationPhotos.position);
  return rows.map((row) => row.uploadId);
}

/** Uploads among `uploadIds` already used by any photo search, as its first photo or a later one. */
export async function findUsedUploads(uploadIds: string[], ex: typeof db | Tx = db): Promise<string[]> {
  if (uploadIds.length === 0) return [];
  const [first, more] = await Promise.all([
    ex.select({ id: aiIdentifications.uploadId }).from(aiIdentifications).where(inArray(aiIdentifications.uploadId, uploadIds)),
    ex.select({ id: aiIdentificationPhotos.uploadId }).from(aiIdentificationPhotos).where(inArray(aiIdentificationPhotos.uploadId, uploadIds)),
  ]);
  return [...first, ...more].map((row) => row.id);
}

/** Photos 2-4 of a new search, in the same transaction as the search itself. */
export async function insertMorePhotos(tx: Tx, identificationId: string, uploadIds: string[]): Promise<void> {
  if (uploadIds.length === 0) return;
  await tx.insert(aiIdentificationPhotos).values(uploadIds.map((uploadId, index) => ({ identificationId, uploadId, position: index + 1 })));
}

/** Identifications a user started since `since` (any outcome). */
export async function countByUserSince(tx: Tx, userId: string, since: Date): Promise<number> {
  const rows = await tx
    .select({ n: count() })
    .from(aiIdentifications)
    .where(and(eq(aiIdentifications.userId, userId), gte(aiIdentifications.createdAt, since)));
  return rows[0]?.n ?? 0;
}

/** Spend recorded since `since`, and how many calls are still waiting or running (not costed yet). */
export async function spendSince(since: Date, ex: typeof db | Tx = db): Promise<{ spentMicroUsd: number; unfinished: number }> {
  const rows = await ex
    .select({
      spent: sum(aiIdentifications.costMicroUsd),
      unfinished: sql<number>`count(*) filter (where ${aiIdentifications.status} in ('pending','running'))`.mapWith(Number),
    })
    .from(aiIdentifications)
    .where(gte(aiIdentifications.createdAt, since));
  return { spentMicroUsd: Number(rows[0]?.spent ?? 0), unfinished: rows[0]?.unfinished ?? 0 };
}

// ---------------------------------------------------------------- the admin switch (2 Dec 2026)

/** The admin's switch. A missing row counts as on (the migration adds it on). */
export async function isSwitchedOn(ex: typeof db | Tx = db): Promise<boolean> {
  const rows = await ex.select({ on: aiSettings.switchedOn }).from(aiSettings).where(eq(aiSettings.id, 1));
  return rows[0]?.on ?? true;
}

/** Set the switch in the caller's transaction. False when it already was in that position (nothing changed). */
export async function setSwitch(tx: Tx, input: { switchedOn: boolean; by: string; at: Date }): Promise<boolean> {
  const rows = await tx
    .insert(aiSettings)
    .values({ id: 1, switchedOn: input.switchedOn, updatedAt: input.at, updatedBy: input.by })
    .onConflictDoUpdate({
      target: aiSettings.id,
      set: { switchedOn: input.switchedOn, updatedAt: input.at, updatedBy: input.by },
      setWhere: ne(aiSettings.switchedOn, input.switchedOn),
    })
    .returning({ id: aiSettings.id });
  return rows.length === 1;
}

/** How many identifications were asked for since `since` (all users). */
export async function countSince(since: Date): Promise<number> {
  const rows = await db.select({ n: count() }).from(aiIdentifications).where(gte(aiIdentifications.createdAt, since));
  return rows[0]?.n ?? 0;
}

/** Insert, or nothing if this photo already has an identification (returns undefined then). */
export async function insert(tx: Tx, values: { userId: string; uploadId: string }): Promise<AiIdentificationRow | undefined> {
  const rows = await tx
    .insert(aiIdentifications)
    .values(values)
    .onConflictDoNothing({ target: aiIdentifications.uploadId })
    .returning();
  return rows[0];
}

/** pending (or running, after a crash or retry) → running. Undefined if it already finished. */
export async function markRunning(id: string): Promise<AiIdentificationRow | undefined> {
  const rows = await db
    .update(aiIdentifications)
    .set({ status: "running" })
    .where(and(eq(aiIdentifications.id, id), inArray(aiIdentifications.status, ["pending", "running"])))
    .returning();
  return rows[0];
}

export interface CallRecord {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costMicroUsd: number;
}

/** Add the cost of one billed call (a retry may follow). Totals add up across attempts. */
export async function addUsage(id: string, call: CallRecord): Promise<void> {
  await db
    .update(aiIdentifications)
    .set({
      provider: call.provider,
      model: call.model,
      inputTokens: sql`${aiIdentifications.inputTokens} + ${call.inputTokens}`,
      outputTokens: sql`${aiIdentifications.outputTokens} + ${call.outputTokens}`,
      costMicroUsd: sql`${aiIdentifications.costMicroUsd} + ${call.costMicroUsd}`,
    })
    .where(eq(aiIdentifications.id, id));
}

/** Finish once: only an unfinished identification changes. */
export async function finish(
  id: string,
  outcome: { status: "done"; result: unknown; durationMs: number } | { status: "failed"; error: string; durationMs?: number },
  now = new Date(),
): Promise<boolean> {
  const rows = await db
    .update(aiIdentifications)
    .set({
      status: outcome.status,
      result: outcome.status === "done" ? outcome.result : null,
      error: outcome.status === "failed" ? outcome.error.slice(0, 500) : null,
      durationMs: outcome.durationMs ?? null,
      finishedAt: now,
    })
    .where(and(eq(aiIdentifications.id, id), inArray(aiIdentifications.status, ["pending", "running"])))
    .returning({ id: aiIdentifications.id });
  return rows.length === 1;
}
