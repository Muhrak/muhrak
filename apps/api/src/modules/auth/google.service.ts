import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { GoogleSignInErrorCode } from "../../schemas";
import { env } from "../../config/env";
import type { UserRow } from "../../db/schema";
import { logger } from "../../shared/logger";
import { issueTokens, type IssuedSession } from "./auth.service";
import * as repo from "./auth.repository";
import { hashPassword } from "./password";
import { createGoogleProvider, type GoogleIdentity, type GoogleProvider } from "./providers/google";
import { endAllSessions } from "./session-state";

/**
 * "Continue with Google" for BUYERS (3 Dec 2026). Business rules only; the
 * HTTP calls to Google are in providers/google.ts.
 *
 * Flow: start → Google → callback (our redirect URI on the web app's own
 * origin, through its /api proxy) → the buyer side's refresh cookie is set
 * and the browser goes to /buyer/login?google=done, which picks the session
 * up like any other sign-in.
 *
 * Security:
 * - `state` (CSRF / login CSRF), PKCE (a stolen code is useless) and
 *   `nonce` (a replayed ID token is refused), all kept in a short-lived,
 *   HMAC-signed, httpOnly cookie that only this browser holds.
 * - Google must say the email is verified.
 * - Buyer only: a seller's or admin's email is refused, like the wrong-side
 *   password login. Buyer and seller stay fully separate.
 * - Linking to an existing buyer whose email was never verified also
 *   replaces its password and ends its sessions: someone may have signed up
 *   with this person's email first, hoping to share the account later.
 */

export class GoogleSignInError extends Error {
  constructor(
    readonly code: GoogleSignInErrorCode,
    message: string,
  ) {
    super(message);
  }
}

let override: GoogleProvider | null | undefined;

/** Tests: a fake Google (null = not configured). `undefined` goes back to the real one from env. */
export function setGoogleProvider(value: GoogleProvider | null | undefined): void {
  override = value;
}

function provider(): GoogleProvider | null {
  if (override !== undefined) return override;
  return env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? createGoogleProvider(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET) : null;
}

/** The redirect URI registered in Google Cloud: the web app's origin, through its /api proxy. */
export function googleRedirectUri(): string {
  return `${env.WEB_APP_URL}${env.AUTH_COOKIE_PATH}/google/callback`;
}

// ---------------------------------------------------------------- the flow cookie

export const GOOGLE_FLOW_TTL_MS = 10 * 60_000;

const flowSchema = z.object({
  s: z.string().min(20).max(100),
  v: z.string().min(43).max(128),
  n: z.string().min(20).max(100),
  x: z.string().max(500).nullable(),
  t: z.number(),
});
type Flow = z.infer<typeof flowSchema>;

function flowKey(): Buffer {
  return createHash("sha256").update(`muhrak-google-flow:${env.JWT_SECRET}`).digest();
}

function sign(body: string): string {
  return createHmac("sha256", flowKey()).update(body).digest("base64url");
}

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function sealFlow(flow: Flow): string {
  const body = Buffer.from(JSON.stringify(flow)).toString("base64url");
  return `${body}.${sign(body)}`;
}

function openFlow(value: string, now: Date): Flow | null {
  const [body, mac, extra] = value.split(".");
  if (!body || !mac || extra !== undefined || !sameText(mac, sign(body))) return null;
  try {
    const flow = flowSchema.safeParse(JSON.parse(Buffer.from(body, "base64url").toString("utf8")));
    if (!flow.success) return null;
    const age = now.getTime() - flow.data.t;
    return age >= 0 && age <= GOOGLE_FLOW_TTL_MS ? flow.data : null;
  } catch {
    return null;
  }
}

/** A path on our own site to come back to, or null (no other sites, no "//host", no control characters). */
export function safeNextPath(next: string | undefined): string | null {
  if (!next || next.length > 500) return null;
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\") || /\p{Cc}/u.test(next)) return null;
  return next;
}

// ---------------------------------------------------------------- start and finish

export function startGoogleSignIn(next: string | undefined, now = new Date()): { url: string; flowCookie: string } {
  const google = provider();
  if (!google) throw new GoogleSignInError("unavailable", "Google sign-in is not configured");
  const flow: Flow = {
    s: randomBytes(32).toString("base64url"),
    v: randomBytes(48).toString("base64url"),
    n: randomBytes(32).toString("base64url"),
    x: safeNextPath(next),
    t: now.getTime(),
  };
  const url = google.authorizationUrl({ state: flow.s, nonce: flow.n, codeVerifier: flow.v, redirectUri: googleRedirectUri() });
  return { url, flowCookie: sealFlow(flow) };
}

export async function finishGoogleSignIn(
  input: { code?: string; state?: string; error?: string; flowCookie?: string },
  now = new Date(),
): Promise<{ session: IssuedSession; next: string | null }> {
  if (input.error) throw new GoogleSignInError("cancelled", `Google answered: ${input.error.slice(0, 40)}`);
  const flow = input.flowCookie ? openFlow(input.flowCookie, now) : null;
  if (!flow || !input.state || !input.code || !sameText(flow.s, input.state)) {
    throw new GoogleSignInError("expired", "Google sign-in flow missing, expired or not started in this browser");
  }
  const google = provider();
  if (!google) throw new GoogleSignInError("unavailable", "Google sign-in is not configured");

  let identity: GoogleIdentity;
  try {
    identity = await google.exchangeCode({ code: input.code, codeVerifier: flow.v, redirectUri: googleRedirectUri() });
  } catch (err) {
    logger.warn({ err }, "Google sign-in: code exchange refused");
    throw new GoogleSignInError("failed", "Google code exchange failed");
  }
  if (!sameText(identity.nonce, flow.n)) throw new GoogleSignInError("failed", "Google ID token nonce does not match");

  const user = await buyerFor(identity, now);
  return { session: await issueTokens(user), next: flow.x };
}

/** Only a buyer that may sign in. */
function usable(user: UserRow): UserRow {
  if (user.role !== "buyer") {
    throw new GoogleSignInError(user.role === "seller" ? "wrong_side" : "failed", `Google sign-in refused for a ${user.role} account`);
  }
  if (user.suspendedAt) throw new GoogleSignInError("suspended", "Google sign-in refused: account suspended");
  return user;
}

/** A password nobody knows (the buyer can set one later with "Forgot password"). */
function unusablePassword(): Promise<string> {
  return hashPassword(randomBytes(32).toString("base64url"));
}

/** Names from Google go into emails and other people's screens: no control characters, 2-120 characters. */
export function nameFrom(identity: GoogleIdentity): string {
  const name = (identity.name ?? "").replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim().slice(0, 120).trim();
  if (name.length >= 2) return name;
  const local = identity.email.split("@")[0]?.replace(/\p{Cc}/gu, "").slice(0, 120) ?? "";
  return local.length >= 2 ? local : "Muhrak buyer";
}

async function buyerFor(identity: GoogleIdentity, now: Date, retried = false): Promise<UserRow> {
  // 1. This Google account is already linked: that buyer, whatever its email is today.
  const linked = await repo.findUserByGoogleSub(identity.subject);
  if (linked) return usable(linked);

  // 2. An account with this email: link it (buyer side only).
  const existing = await repo.findUserByEmail(identity.email);
  if (existing) {
    usable(existing);
    if (existing.googleSub) {
      throw new GoogleSignInError("failed", "This email's account is linked to another Google account");
    }
    if (existing.emailVerifiedAt) {
      const row = await repo.linkGoogleAccount(existing.id, identity.subject);
      if (row) return row;
    } else {
      // Never verified: whoever set its password never proved this inbox. Google just did.
      const row = await repo.linkGoogleAccount(existing.id, identity.subject, { emailVerifiedAt: now, passwordHash: await unusablePassword() });
      if (row) {
        await endAllSessions(row.id);
        await repo.invalidateEmailVerificationTokensForUser(row.id);
        await repo.invalidatePasswordResetTokensForUser(row.id);
        logger.info({ userId: row.id }, "Google sign-in verified an unverified buyer; old password removed");
        return row;
      }
    }
    // Linked by a parallel request at the same moment: look again once.
    if (!retried) return buyerFor(identity, now, true);
    throw new GoogleSignInError("failed", "Google account link raced");
  }

  // 3. New buyer: the email is verified by Google.
  try {
    return await repo.insertUser({
      email: identity.email,
      passwordHash: await unusablePassword(),
      fullName: nameFrom(identity),
      role: "buyer",
      emailVerifiedAt: now,
      googleSub: identity.subject,
    });
  } catch (err) {
    const code = (err as { code?: unknown; cause?: { code?: unknown } }).code ?? (err as { cause?: { code?: unknown } }).cause?.code;
    // The same person in two tabs at once: the unique email or Google id lets one through.
    if (code === "23505" && !retried) return buyerFor(identity, now, true);
    throw err;
  }
}
