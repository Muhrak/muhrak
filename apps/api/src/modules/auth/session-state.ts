import * as repo from "./auth.repository";

/**
 * What every signed-in request checks about its account (Day 17 security
 * pass, 2 Dec 2026): is it suspended, and were its sessions ended after
 * this access token was issued (sign out everywhere, password change or
 * reset, an admin's sign-out or suspension, a stolen refresh token)? Then
 * the access token stops working at once instead of living out its
 * 15 minutes.
 *
 * Answers are cached for a short time in this process (one API copy);
 * every change made here forgets the cached answer straight away.
 */

const CACHE_MS = 30_000;

export interface AuthState {
  suspended: boolean;
  /** Access tokens issued before this second are no longer accepted (0 = none ended). */
  validAfterSec: number;
}

const cache = new Map<string, AuthState & { at: number }>();

export async function getAuthState(userId: string, now = Date.now()): Promise<AuthState> {
  const hit = cache.get(userId);
  if (hit && now - hit.at < CACHE_MS) return hit;
  const row = await repo.findAuthState(userId);
  const state: AuthState = {
    suspended: row?.suspendedAt != null,
    validAfterSec: row?.sessionsValidAfter ? Math.floor(row.sessionsValidAfter.getTime() / 1000) : 0,
  };
  if (cache.size > 50_000) cache.clear();
  cache.set(userId, { ...state, at: now });
  return state;
}

/** Call after a change to the account's suspension or sessions has been saved (after the transaction commits). */
export function forgetAuthState(userId: string): void {
  cache.delete(userId);
}

/** End every session of the account now: refresh tokens revoked, access tokens refused from this moment. */
export async function endAllSessions(userId: string): Promise<void> {
  await repo.revokeAllRefreshTokensForUser(userId);
  forgetAuthState(userId);
}

/** For tests. */
export function clearAuthStateCache(): void {
  cache.clear();
}
