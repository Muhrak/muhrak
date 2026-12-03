import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRow } from "../../db/schema";

// The service reads env at import time; give it what it needs without a .env file.
vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
    WEB_APP_URL: "https://muhrak.test",
  });
});

vi.mock("./auth.repository", () => ({
  findUserByEmail: vi.fn(),
  findUserByGoogleSub: vi.fn(),
  linkGoogleAccount: vi.fn(),
  insertUser: vi.fn(),
  insertRefreshToken: vi.fn(),
  invalidateEmailVerificationTokensForUser: vi.fn(),
  invalidatePasswordResetTokensForUser: vi.fn(),
}));
vi.mock("./password", () => ({ hashPassword: vi.fn(async () => "scrypt$random$hash"), verifyPassword: vi.fn() }));
vi.mock("./session-state", () => ({ endAllSessions: vi.fn() }));
vi.mock("../notification", () => ({}));

const repo = await import("./auth.repository");
const { endAllSessions } = await import("./session-state");
const { finishGoogleSignIn, googleRedirectUri, nameFrom, safeNextPath, setGoogleProvider, startGoogleSignIn, GOOGLE_FLOW_TTL_MS } = await import(
  "./google.service"
);
const { codeChallenge, createGoogleProvider, readIdToken } = await import("./providers/google");
import type { GoogleIdentity, GoogleProvider } from "./providers/google";

const SUB = "109876543210987654321";
const EMAIL = "khalid@gmail.com";

function user(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    email: EMAIL,
    passwordHash: "scrypt$00$00",
    fullName: "Khalid Al Balushi",
    role: "buyer",
    emailVerifiedAt: new Date("2026-11-10T08:05:00Z"),
    totpSecret: null,
    totpLastStep: null,
    googleSub: null,
    suspendedAt: null,
    sessionsValidAfter: null,
    suspendedReason: null,
    suspendedBy: null,
    createdAt: new Date("2026-11-10T08:00:00Z"),
    updatedAt: new Date("2026-11-10T08:00:00Z"),
    ...overrides,
  } as UserRow;
}

/** A fake Google that answers with `identity` (its nonce taken from the authorization URL). */
function fakeGoogle(identity: Partial<GoogleIdentity> = {}, options: { fail?: boolean; wrongNonce?: boolean } = {}) {
  let nonce = "";
  const seen: { codeVerifier?: string; redirectUri?: string } = {};
  const google: GoogleProvider = {
    authorizationUrl(input) {
      nonce = input.nonce;
      return `https://accounts.google.test/auth?state=${input.state}&challenge=${codeChallenge(input.codeVerifier)}`;
    },
    async exchangeCode(input) {
      seen.codeVerifier = input.codeVerifier;
      seen.redirectUri = input.redirectUri;
      if (options.fail) throw new Error("invalid_grant");
      return { subject: SUB, email: EMAIL, name: "Khalid Al Balushi", nonce: options.wrongNonce ? "another-nonce-value-xxxxxx" : nonce, ...identity };
    },
  };
  return { google, seen };
}

/** Start a flow and come back from Google with its state. */
async function signIn(google: GoogleProvider, next?: string, tamper?: (state: string, cookie: string) => { state?: string; flowCookie?: string }) {
  setGoogleProvider(google);
  const now = new Date("2026-12-03T10:00:00Z");
  const { url, flowCookie } = startGoogleSignIn(next, now);
  const state = new URL(url).searchParams.get("state")!;
  const changed = tamper?.(state, flowCookie) ?? {};
  return finishGoogleSignIn({ code: "4/one-time-code", state: changed.state ?? state, flowCookie: changed.flowCookie ?? flowCookie }, new Date(now.getTime() + 30_000));
}

describe("Continue with Google (buyers)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(repo.findUserByGoogleSub).mockResolvedValue(undefined);
    vi.mocked(repo.findUserByEmail).mockResolvedValue(undefined);
  });

  it("creates a new buyer, email verified by Google, and signs them in", async () => {
    vi.mocked(repo.insertUser).mockImplementation(async (values) => user({ ...values, id: "33333333-3333-4333-8333-333333333333" } as Partial<UserRow>));
    const { google, seen } = fakeGoogle();
    const { session, next } = await signIn(google, "/garage/new");
    expect(session.user.role).toBe("buyer");
    expect(session.refreshToken).toBeTruthy();
    expect(next).toBe("/garage/new");
    const values = vi.mocked(repo.insertUser).mock.calls[0]![0];
    expect(values).toMatchObject({ email: EMAIL, role: "buyer", googleSub: SUB, fullName: "Khalid Al Balushi" });
    expect(values.emailVerifiedAt).toBeInstanceOf(Date);
    expect(values.passwordHash).toBe("scrypt$random$hash"); // a password nobody knows
    expect(seen.redirectUri).toBe("https://muhrak.test/api/v1/auth/google/callback");
    expect(seen.codeVerifier!.length).toBeGreaterThanOrEqual(43);
  });

  it("signs in the buyer already linked to this Google account", async () => {
    vi.mocked(repo.findUserByGoogleSub).mockResolvedValue(user({ googleSub: SUB }));
    const { session } = await signIn(fakeGoogle().google);
    expect(session.user.id).toBe(user().id);
    expect(repo.insertUser).not.toHaveBeenCalled();
    expect(repo.linkGoogleAccount).not.toHaveBeenCalled();
  });

  it("links an existing verified buyer with the same email, password untouched", async () => {
    vi.mocked(repo.findUserByEmail).mockResolvedValue(user());
    vi.mocked(repo.linkGoogleAccount).mockResolvedValue(user({ googleSub: SUB }));
    await signIn(fakeGoogle().google);
    expect(repo.linkGoogleAccount).toHaveBeenCalledWith(user().id, SUB);
    expect(endAllSessions).not.toHaveBeenCalled();
  });

  it("an UNVERIFIED buyer with this email: verified, old password replaced, sessions ended (pre-registration takeover)", async () => {
    vi.mocked(repo.findUserByEmail).mockResolvedValue(user({ emailVerifiedAt: null }));
    vi.mocked(repo.linkGoogleAccount).mockResolvedValue(user({ googleSub: SUB }));
    await signIn(fakeGoogle().google);
    const extra = vi.mocked(repo.linkGoogleAccount).mock.calls[0]![2]!;
    expect(extra.emailVerifiedAt).toBeInstanceOf(Date);
    expect(extra.passwordHash).toBe("scrypt$random$hash");
    expect(endAllSessions).toHaveBeenCalledWith(user().id);
    expect(repo.invalidateEmailVerificationTokensForUser).toHaveBeenCalled();
    expect(repo.invalidatePasswordResetTokensForUser).toHaveBeenCalled();
  });

  it("refuses a seller's email (wrong side) and an admin's", async () => {
    vi.mocked(repo.findUserByEmail).mockResolvedValue(user({ role: "seller" }));
    await expect(signIn(fakeGoogle().google)).rejects.toMatchObject({ code: "wrong_side" });
    vi.mocked(repo.findUserByEmail).mockResolvedValue(user({ role: "admin" }));
    await expect(signIn(fakeGoogle().google)).rejects.toMatchObject({ code: "failed" });
    expect(repo.linkGoogleAccount).not.toHaveBeenCalled();
    expect(repo.insertRefreshToken).not.toHaveBeenCalled();
  });

  it("refuses a suspended buyer, linked or not", async () => {
    vi.mocked(repo.findUserByGoogleSub).mockResolvedValue(user({ googleSub: SUB, suspendedAt: new Date() }));
    await expect(signIn(fakeGoogle().google)).rejects.toMatchObject({ code: "suspended" });
    vi.mocked(repo.findUserByGoogleSub).mockResolvedValue(undefined);
    vi.mocked(repo.findUserByEmail).mockResolvedValue(user({ suspendedAt: new Date() }));
    await expect(signIn(fakeGoogle().google)).rejects.toMatchObject({ code: "suspended" });
    expect(repo.insertRefreshToken).not.toHaveBeenCalled();
  });

  it("refuses when the email's account is linked to ANOTHER Google account", async () => {
    vi.mocked(repo.findUserByEmail).mockResolvedValue(user({ googleSub: "another-google-account" }));
    await expect(signIn(fakeGoogle().google)).rejects.toMatchObject({ code: "failed" });
  });

  it("refuses a tampered or swapped state, a forged or missing flow cookie, and an old flow", async () => {
    const { google } = fakeGoogle();
    await expect(signIn(google, undefined, () => ({ state: "x".repeat(43) }))).rejects.toMatchObject({ code: "expired" });
    await expect(signIn(google, undefined, (_s, cookie) => ({ flowCookie: `${cookie.split(".")[0]}.forged` }))).rejects.toMatchObject({ code: "expired" });
    await expect(signIn(google, undefined, () => ({ flowCookie: "" }))).rejects.toMatchObject({ code: "expired" });
    // A cookie from another browser's flow does not match this state.
    const other = startGoogleSignIn(undefined, new Date("2026-12-03T10:00:00Z"));
    await expect(signIn(google, undefined, () => ({ flowCookie: other.flowCookie }))).rejects.toMatchObject({ code: "expired" });
    // Older than 10 minutes.
    setGoogleProvider(google);
    const started = new Date("2026-12-03T10:00:00Z");
    const { url, flowCookie } = startGoogleSignIn(undefined, started);
    const state = new URL(url).searchParams.get("state")!;
    await expect(
      finishGoogleSignIn({ code: "c", state, flowCookie }, new Date(started.getTime() + GOOGLE_FLOW_TTL_MS + 1)),
    ).rejects.toMatchObject({ code: "expired" });
    expect(repo.insertRefreshToken).not.toHaveBeenCalled();
  });

  it("refuses a replayed ID token (nonce of another flow) and a refused code", async () => {
    await expect(signIn(fakeGoogle({}, { wrongNonce: true }).google)).rejects.toMatchObject({ code: "failed" });
    await expect(signIn(fakeGoogle({}, { fail: true }).google)).rejects.toMatchObject({ code: "failed" });
    expect(repo.insertRefreshToken).not.toHaveBeenCalled();
  });

  it("the buyer pressed Cancel on Google's page", async () => {
    await expect(finishGoogleSignIn({ error: "access_denied" })).rejects.toMatchObject({ code: "cancelled" });
  });

  it("not configured: unavailable, at the start and on the way back", async () => {
    setGoogleProvider(null);
    expect(() => startGoogleSignIn(undefined)).toThrow(expect.objectContaining({ code: "unavailable" }));
  });

  it("only keeps a path on our own site to come back to", () => {
    expect(safeNextPath("/sellers/abc?quote=1")).toBe("/sellers/abc?quote=1");
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "evil", "/a\nb", "/" + "a".repeat(600), undefined]) {
      expect(safeNextPath(bad)).toBeNull();
    }
  });

  it("cleans the name Google gives (no control characters, 120 max, a fallback)", () => {
    const base = { subject: SUB, email: "sara.k@gmail.com", nonce: "n" };
    expect(nameFrom({ ...base, name: "  Sara\u0007 Al   Hinai " })).toBe("Sara Al Hinai");
    expect(nameFrom({ ...base, name: "x".repeat(300) })).toHaveLength(120);
    expect(nameFrom({ ...base, name: null })).toBe("sara.k");
  });

  it("the redirect URI is the web app's own origin, through its /api proxy", () => {
    expect(googleRedirectUri()).toBe("https://muhrak.test/api/v1/auth/google/callback");
  });
});

// ---------------------------------------------------------------- the real provider, against a fake Google

function idToken(claims: Record<string, unknown>): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "RS256" })}.${part(claims)}.signature`;
}

const CLIENT = "123-abc.apps.googleusercontent.com";
const NOW = Date.parse("2026-12-03T10:00:00Z");
const good = { iss: "https://accounts.google.com", aud: CLIENT, sub: SUB, email: "Khalid@Gmail.com", email_verified: true, name: "Khalid", nonce: "nonce-1", exp: NOW / 1000 + 600 };

describe("Google provider", () => {
  it("reads a valid ID token (email lower-cased)", () => {
    expect(readIdToken(idToken(good), CLIENT, NOW)).toEqual({ subject: SUB, email: "khalid@gmail.com", name: "Khalid", nonce: "nonce-1" });
  });

  it("refuses another app's token, a wrong issuer, an expired token, an unverified email, a missing nonce or garbage", () => {
    for (const bad of [
      { ...good, aud: "999-other.apps.googleusercontent.com" },
      { ...good, iss: "https://evil.test" },
      { ...good, exp: NOW / 1000 - 1 },
      { ...good, email_verified: false },
      { ...good, nonce: undefined },
    ]) {
      expect(() => readIdToken(idToken(bad), CLIENT, NOW)).toThrow();
    }
    expect(() => readIdToken("not-a-token", CLIENT, NOW)).toThrow();
  });

  it("sends the code with the PKCE verifier and the secret to Google's token endpoint", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id_token: idToken({ ...good, exp: Date.now() / 1000 + 600 }) }), { status: 200 }));
    const provider = createGoogleProvider(CLIENT, "secret-value-that-is-long-enough", fetchImpl as unknown as typeof fetch);
    const identity = await provider.exchangeCode({ code: "4/code", codeVerifier: "v".repeat(64), redirectUri: "https://muhrak.test/cb" });
    expect(identity.subject).toBe(SUB);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    const body = new URLSearchParams(String(init.body));
    expect(body.get("code_verifier")).toBe("v".repeat(64));
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("redirect_uri")).toBe("https://muhrak.test/cb");
  });

  it("a refused code is an error (never a sign-in)", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }));
    const provider = createGoogleProvider(CLIENT, "secret-value-that-is-long-enough", fetchImpl as unknown as typeof fetch);
    await expect(provider.exchangeCode({ code: "used", codeVerifier: "v".repeat(64), redirectUri: "x" })).rejects.toThrow(/400 \(invalid_grant\)/);
  });

  it("asks only for openid, email and profile, with PKCE S256", () => {
    const provider = createGoogleProvider(CLIENT, "secret-value-that-is-long-enough");
    const url = new URL(provider.authorizationUrl({ state: "s", nonce: "n", codeVerifier: "v".repeat(64), redirectUri: "https://muhrak.test/cb" }));
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toBe(codeChallenge("v".repeat(64)));
  });
});
