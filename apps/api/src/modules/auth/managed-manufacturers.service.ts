import { randomUUID } from "node:crypto";
import { notFound } from "../../shared/errors";
import { forgetAuthState } from "./session-state";
import * as repo from "./auth.repository";

/**
 * Muhrak-managed manufacturers (developer request, 11 Dec 2026): companies
 * Muhrak lists from the admin console (the old muhrak.com data), with no
 * account of their own. The account row exists only so the seller and
 * catalog modules work unchanged; it can never be used:
 *
 * - the email is a random address on the reserved `.invalid` domain (no
 *   inbox can exist), so no code, link or notification can reach anyone;
 * - the password hash is not a scrypt hash, so no password matches it;
 * - login, verification codes and password resets refuse it explicitly too;
 * - the admin "Users" list and its actions (suspend, sign out, reset) leave
 *   it out; hiding it uses `suspended_at` with no email.
 */

/** Not a scrypt hash: `verifyPassword` refuses it for every password. */
const NO_LOGIN_HASH = "managed$no-login$-";

export async function createManagedManufacturerAccount(tx: repo.Tx, companyName: string, at = new Date()): Promise<string> {
  const row = await repo.insertManagedManufacturer(tx, {
    email: `managed-${randomUUID()}@managed.muhrak.invalid`,
    passwordHash: NO_LOGIN_HASH,
    fullName: companyName,
    at,
  });
  return row.id;
}

export function renameManagedManufacturer(tx: repo.Tx, id: string, companyName: string): Promise<void> {
  return repo.renameManaged(tx, id, companyName);
}

/** Managed manufacturers among `ids` (all of them when null). */
export async function getManagedSellerIds(ids: string[] | null = null): Promise<Set<string>> {
  return new Set(await repo.findManagedIds(ids ? [...new Set(ids)] : null));
}

export async function isManagedSeller(id: string): Promise<boolean> {
  return (await repo.findManagedIds([id])).length > 0;
}

/** For the admin console: the account's state (hidden or not), 404 when it is not a managed manufacturer. */
export async function getManagedAccount(id: string): Promise<{ id: string; hidden: boolean; createdAt: Date }> {
  const row = await repo.findManaged(id);
  if (!row) throw notFound("Manufacturer not found");
  return { id: row.id, hidden: row.suspendedAt !== null, createdAt: row.createdAt };
}

/** Hide from buyers (or show again). No email: nobody to tell. */
export async function setManagedManufacturerHidden(id: string, hidden: boolean, adminUserId: string, at = new Date()): Promise<void> {
  const row = await repo.setManagedHidden(id, hidden ? { at, by: adminUserId } : null);
  if (!row) throw notFound("Manufacturer not found");
  forgetAuthState(id);
}

export { inTransaction as inAuthTransaction, type Tx as AuthTx } from "./auth.repository";
