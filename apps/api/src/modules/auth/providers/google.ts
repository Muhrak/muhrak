import { createHash } from "node:crypto";
import { z } from "zod";

/**
 * Google sign-in (3 Dec 2026, buyers only): OpenID Connect with the
 * authorization code flow and PKCE, over plain fetch (no SDK, like Gemini).
 * Behind a small interface so tests use a fake and the service never talks
 * HTTP itself.
 *
 * Only three scopes: `openid` (the stable account id), `email` (the address
 * and whether Google verified it) and `profile` (the name). Nothing else of
 * the Google account is ever requested.
 */

/** Who signed in, as Google states it. `nonce` is checked by the service against the one it sent. */
export interface GoogleIdentity {
  subject: string;
  email: string;
  name: string | null;
  nonce: string;
}

export interface GoogleProvider {
  authorizationUrl(input: { state: string; nonce: string; codeVerifier: string; redirectUri: string }): string;
  /** Trade the one-time code for the signed-in identity. Throws if Google refuses or the answer is not valid. */
  exchangeCode(input: { code: string; codeVerifier: string; redirectUri: string }): Promise<GoogleIdentity>;
}

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const TIMEOUT_MS = 10_000;

const tokenResponseSchema = z.object({ id_token: z.string().min(20).max(10_000) });

const claimsSchema = z.object({
  iss: z.string(),
  aud: z.string(),
  sub: z.string().min(1).max(255),
  email: z.string().trim().toLowerCase().email().max(254),
  email_verified: z.literal(true),
  name: z.string().max(500).optional(),
  nonce: z.string().min(1).max(200),
  exp: z.number(),
});

/** base64url SHA-256 of the verifier (PKCE "S256"). */
export function codeChallenge(codeVerifier: string): string {
  return createHash("sha256").update(codeVerifier).digest("base64url");
}

/** The payload of an ID token (header.payload.signature), or null if it is not one. */
function decodePayload(idToken: string): unknown {
  const parts = idToken.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as unknown;
  } catch {
    return null;
  }
}

/**
 * Check what Google says, per OpenID Connect Core 3.1.3.7. The token comes
 * straight from Google's token endpoint over HTTPS (TLS checks the server),
 * which the spec allows in place of checking the token's signature; every
 * claim below is still checked.
 */
export function readIdToken(idToken: string, clientId: string, now = Date.now()): GoogleIdentity {
  const claims = claimsSchema.safeParse(decodePayload(idToken));
  if (!claims.success) throw new Error("Google ID token is missing claims or the email is not verified");
  const c = claims.data;
  if (!ISSUERS.has(c.iss)) throw new Error("Google ID token has the wrong issuer");
  if (c.aud !== clientId) throw new Error("Google ID token is for another app");
  if (c.exp * 1000 <= now) throw new Error("Google ID token has expired");
  return { subject: c.sub, email: c.email, name: c.name?.trim() || null, nonce: c.nonce };
}

export function createGoogleProvider(clientId: string, clientSecret: string, fetchImpl: typeof fetch = fetch): GoogleProvider {
  return {
    authorizationUrl({ state, nonce, codeVerifier, redirectUri }) {
      const url = new URL(AUTH_ENDPOINT);
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "openid email profile",
        state,
        nonce,
        code_challenge: codeChallenge(codeVerifier),
        code_challenge_method: "S256",
        // Always let the buyer pick the account (shared computers).
        prompt: "select_account",
      }).toString();
      return url.toString();
    },

    async exchangeCode({ code, codeVerifier, redirectUri }) {
      const response = await fetchImpl(TOKEN_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
          code_verifier: codeVerifier,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        // Google's error code only (e.g. invalid_grant): never the body's other fields.
        const reason = await response
          .json()
          .then((body: unknown) => (body as { error?: unknown }).error)
          .catch(() => undefined);
        throw new Error(`Google token endpoint answered ${response.status}${typeof reason === "string" ? ` (${reason.slice(0, 40)})` : ""}`);
      }
      const body = tokenResponseSchema.safeParse(await response.json());
      if (!body.success) throw new Error("Google token endpoint answered without an ID token");
      return readIdToken(body.data.id_token, clientId);
    },
  };
}
