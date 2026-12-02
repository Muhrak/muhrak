import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRow } from "../../db/schema";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
    WEB_APP_URL: "https://muhrak.example",
  });
});

const TX = { tx: true };
vi.mock("../../shared/jobs", () => ({ enqueueJob: vi.fn(async () => true), wakeWorker: vi.fn() }));
vi.mock("./auth.repository", () => ({
  findUserById: vi.fn(),
  findUserByEmail: vi.fn(),
  inTransaction: vi.fn(async (work: (tx: unknown) => unknown) => work(TX)),
  lockMarketUser: vi.fn(),
  setSuspension: vi.fn(),
  revokeAllRefreshTokensForUserTx: vi.fn(),
  findSuspendedAt: vi.fn(),
  findAuthState: vi.fn(async () => ({ suspendedAt: null, sessionsValidAfter: null })),
  findSuspendedIds: vi.fn(),
  listUsersForAdmin: vi.fn(),
  findLatestPasswordResetToken: vi.fn(),
  invalidatePasswordResetTokensForUser: vi.fn(),
  insertPasswordResetToken: vi.fn(),
}));
vi.mock("./password", () => ({ verifyPassword: vi.fn(), hashPassword: vi.fn() }));
vi.mock("../audit", () => ({ recordAudit: vi.fn() }));
vi.mock("../notification", () => ({
  sendAccountSuspendedEmail: vi.fn(),
  sendAccountReinstatedEmail: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
}));

const repo = await import("./auth.repository");
const { verifyPassword } = await import("./password");
const { recordAudit } = await import("../audit");
const { sendAccountSuspendedEmail, sendAccountReinstatedEmail, sendPasswordResetEmail } = await import("../notification");
const svc = await import("./admin-users.service");
const { suspendUserSchema, adminUserListQuerySchema } = await import("../../schemas");

const ADMIN = { userId: "00000000-0000-4000-8000-0000000000aa", ip: "1.2.3.4" };
let n = 0;
function user(extra: Partial<UserRow> = {}): UserRow {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    email: `u${n}@example.test`,
    fullName: "Some User",
    role: "seller",
    passwordHash: "x",
    emailVerifiedAt: new Date(),
    suspendedAt: null,
    sessionsValidAfter: null,
    suspendedReason: null,
    suspendedBy: null,
    totpSecret: null,
    totpLastStep: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...extra,
  } as UserRow;
}
const REASON = "Sold counterfeit parts to two buyers";
const adminRow = user({ id: ADMIN.userId, role: "admin" });

beforeEach(() => {
  vi.clearAllMocks();
  svc.clearSuspendedCache();
  // confirmPassword reads the ADMIN's own row.
  vi.mocked(repo.findUserById).mockImplementation(async (id) => (id === ADMIN.userId ? adminRow : undefined));
  vi.mocked(verifyPassword).mockResolvedValue(true);
});

describe("suspendUser", () => {
  it("suspends, ends every session, audits and emails the reason, all in one transaction", async () => {
    const target = user();
    vi.mocked(repo.lockMarketUser).mockResolvedValue(target);
    await svc.suspendUser(ADMIN, target.id, { reason: REASON, password: "pw" });
    expect(repo.setSuspension).toHaveBeenCalledWith(TX, target.id, expect.objectContaining({ suspendedReason: REASON, suspendedBy: ADMIN.userId }));
    expect(repo.revokeAllRefreshTokensForUserTx).toHaveBeenCalledWith(TX, target.id);
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "user.suspended", entityId: target.id, actorUserId: ADMIN.userId, ip: "1.2.3.4" }), TX);
    expect(sendAccountSuspendedEmail).toHaveBeenCalledWith(expect.objectContaining({ to: target.email, reason: REASON }), TX);
    // Day 17: blocked in chat too, queued in the same transaction.
    const { enqueueJob } = await import("../../shared/jobs");
    expect(enqueueJob).toHaveBeenCalledWith("chat", "chat-user-access", { userId: target.id, active: false }, expect.objectContaining({ tx: TX }));
    // Blocked at once: the cached answer was forgotten, so the next check reads the new state.
    vi.mocked(repo.findAuthState).mockResolvedValue({ suspendedAt: new Date(), sessionsValidAfter: new Date() });
    expect(await svc.isUserSuspended(target.id)).toBe(true);
    expect(repo.findAuthState).toHaveBeenCalledTimes(1);
  });

  it("wrong admin password: nothing happens", async () => {
    vi.mocked(verifyPassword).mockResolvedValue(false);
    await expect(svc.suspendUser(ADMIN, user().id, { reason: REASON, password: "bad" })).rejects.toMatchObject({ status: 403, code: "password_incorrect" });
    expect(repo.lockMarketUser).not.toHaveBeenCalled();
    expect(repo.setSuspension).not.toHaveBeenCalled();
  });

  it("a non-admin calling the service is refused by the password check (wrong side)", async () => {
    const buyer = user({ role: "buyer" });
    vi.mocked(repo.findUserById).mockResolvedValue(buyer);
    await expect(svc.suspendUser({ userId: buyer.id, ip: null }, user().id, { reason: REASON, password: "pw" })).rejects.toMatchObject({ status: 403 });
    expect(repo.setSuspension).not.toHaveBeenCalled();
  });

  it("admins (and unknown ids) cannot be suspended: not found", async () => {
    vi.mocked(repo.lockMarketUser).mockResolvedValue(undefined); // the query only matches buyers and sellers
    await expect(svc.suspendUser(ADMIN, ADMIN.userId, { reason: REASON, password: "pw" })).rejects.toMatchObject({ status: 404 });
    expect(repo.setSuspension).not.toHaveBeenCalled();
  });

  it("already suspended (double click): 409, no second email or audit row", async () => {
    vi.mocked(repo.lockMarketUser).mockResolvedValue(user({ suspendedAt: new Date() }));
    await expect(svc.suspendUser(ADMIN, user().id, { reason: REASON, password: "pw" })).rejects.toMatchObject({ status: 409 });
    expect(recordAudit).not.toHaveBeenCalled();
    expect(sendAccountSuspendedEmail).not.toHaveBeenCalled();
  });

  it("reason: 10-500 plain characters", () => {
    expect(suspendUserSchema.safeParse({ reason: "too short", password: "pw" }).success).toBe(false);
    expect(suspendUserSchema.safeParse({ reason: "x".repeat(501), password: "pw" }).success).toBe(false);
    expect(suspendUserSchema.safeParse({ reason: "Fraud ‮ reversed text", password: "pw" }).success).toBe(false);
    expect(suspendUserSchema.safeParse({ reason: REASON, password: "" }).success).toBe(false);
  });
});

describe("reinstateUser", () => {
  it("lifts the suspension, audits, emails, and the cache forgets it", async () => {
    const target = user({ suspendedAt: new Date(), suspendedReason: REASON });
    vi.mocked(repo.lockMarketUser).mockResolvedValue(target);
    await svc.reinstateUser(ADMIN, target.id, { reason: "Checked with the buyers, it was a mistake", password: "pw" });
    expect(repo.setSuspension).toHaveBeenCalledWith(TX, target.id, { suspendedAt: null, suspendedReason: null, suspendedBy: null });
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "user.reinstated" }), TX);
    expect(sendAccountReinstatedEmail).toHaveBeenCalledWith(expect.objectContaining({ to: target.email, loginUrl: "https://muhrak.example/seller/login" }), TX);
    vi.mocked(repo.findAuthState).mockResolvedValue({ suspendedAt: null, sessionsValidAfter: null });
    expect(await svc.isUserSuspended(target.id)).toBe(false);
    expect(repo.findAuthState).toHaveBeenCalledTimes(1);
  });

  it("not suspended: 409", async () => {
    vi.mocked(repo.lockMarketUser).mockResolvedValue(user());
    await expect(svc.reinstateUser(ADMIN, user().id, { reason: "Checked with the buyers", password: "pw" })).rejects.toMatchObject({ status: 409 });
    expect(repo.setSuspension).not.toHaveBeenCalled();
  });
});

describe("other admin actions", () => {
  it("sign out everywhere: tokens revoked and audited", async () => {
    const target = user();
    vi.mocked(repo.lockMarketUser).mockResolvedValue(target);
    await svc.signOutUserForAdmin(ADMIN, target.id);
    expect(repo.revokeAllRefreshTokensForUserTx).toHaveBeenCalledWith(TX, target.id);
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "user.signed_out" }), TX);
  });

  it("password reset link: the normal reset email to the user, audited; never for a suspended account or an admin", async () => {
    const target = user({ role: "buyer" });
    vi.mocked(repo.findUserById).mockImplementation(async (id) => (id === target.id ? target : undefined));
    vi.mocked(repo.findUserByEmail).mockResolvedValue(target);
    await svc.sendPasswordResetForAdmin(ADMIN, target.id);
    expect(sendPasswordResetEmail).toHaveBeenCalledWith(expect.objectContaining({ to: target.email }));
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "user.password_reset_sent", entityId: target.id }));

    const suspended = user({ suspendedAt: new Date() });
    vi.mocked(repo.findUserById).mockResolvedValue(suspended);
    await expect(svc.sendPasswordResetForAdmin(ADMIN, suspended.id)).rejects.toMatchObject({ status: 409 });
    vi.mocked(repo.findUserById).mockResolvedValue(adminRow);
    await expect(svc.sendPasswordResetForAdmin(ADMIN, ADMIN.userId)).rejects.toMatchObject({ status: 404 });
  });
});

describe("list", () => {
  it("search text is escaped (a % or _ is literal), and a tampered cursor is refused", async () => {
    vi.mocked(repo.listUsersForAdmin).mockResolvedValue([]);
    await svc.listUsersForAdmin(adminUserListQuerySchema.parse({ q: "50%_off" }));
    expect(vi.mocked(repo.listUsersForAdmin).mock.calls[0]![0].pattern).toBe("%50\\%\\_off%");
    await expect(svc.listUsersForAdmin(adminUserListQuerySchema.parse({ cursor: "not-a-cursor" }))).rejects.toMatchObject({ status: 400 });
    const evil = Buffer.from(JSON.stringify(["2026-11-29'; drop table users;--", "x"])).toString("base64url");
    await expect(svc.listUsersForAdmin(adminUserListQuerySchema.parse({ cursor: evil }))).rejects.toMatchObject({ status: 400 });
  });

  it("list query: only buyer/seller roles and known statuses accepted", () => {
    expect(adminUserListQuerySchema.safeParse({ role: "admin" }).success).toBe(false);
    expect(adminUserListQuerySchema.safeParse({ status: "deleted" }).success).toBe(false);
    expect(adminUserListQuerySchema.safeParse({ limit: 500 }).success).toBe(false);
  });
});

describe("a suspended account is blocked everywhere", () => {
  it("login: right password -> 403 account_suspended; wrong password -> the usual 401 (reveals nothing)", async () => {
    const { login } = await import("./auth.service");
    const target = user({ role: "buyer", suspendedAt: new Date() });
    vi.mocked(repo.findUserByEmail).mockResolvedValue(target);
    vi.mocked(verifyPassword).mockResolvedValue(true);
    await expect(login({ email: target.email, password: "right", role: "buyer" }, "9.9.9.9")).rejects.toMatchObject({ status: 403, code: "account_suspended" });
    vi.mocked(verifyPassword).mockResolvedValue(false);
    await expect(login({ email: target.email, password: "wrong", role: "buyer" }, "9.9.9.8")).rejects.toMatchObject({ status: 401 });
  });

  it("an access token issued before the suspension stops working at once", async () => {
    const { requireAuth } = await import("./auth.middleware");
    const { signAccessToken } = await import("./tokens");
    const target = user({ role: "seller" });
    const token = await signAccessToken({ userId: target.id, role: "seller" });
    const run = async () => {
      let passed: unknown = "not called";
      await requireAuth({ headers: { authorization: `Bearer ${token}` } } as never, {} as never, (error?: unknown) => {
        passed = error ?? null;
      });
      return passed;
    };
    vi.mocked(repo.findAuthState).mockResolvedValue({ suspendedAt: null, sessionsValidAfter: null });
    expect(await run()).toBeNull();
    vi.mocked(repo.lockMarketUser).mockResolvedValue(target);
    await svc.suspendUser(ADMIN, target.id, { reason: REASON, password: "pw" });
    vi.mocked(repo.findAuthState).mockResolvedValue({ suspendedAt: new Date(), sessionsValidAfter: new Date() });
    expect(await run()).toMatchObject({ status: 401, code: "account_suspended" });
  });

  it("Day 17: an access token issued before the account's sessions were ended is refused; a newer one works", async () => {
    const { requireAuth } = await import("./auth.middleware");
    const { signAccessToken } = await import("./tokens");
    const { clearAuthStateCache } = await import("./session-state");
    const target = user({ role: "buyer" });
    const old = await signAccessToken({ userId: target.id, role: "buyer" });
    const run = async (token: string) => {
      let passed: unknown = "not called";
      await requireAuth({ headers: { authorization: `Bearer ${token}` } } as never, {} as never, (error?: unknown) => {
        passed = error ?? null;
      });
      return passed;
    };
    clearAuthStateCache();
    vi.mocked(repo.findAuthState).mockResolvedValue({ suspendedAt: null, sessionsValidAfter: new Date(Date.now() + 2000) });
    expect(await run(old)).toMatchObject({ status: 401, message: "Session has ended" });
    clearAuthStateCache();
    vi.mocked(repo.findAuthState).mockResolvedValue({ suspendedAt: null, sessionsValidAfter: new Date(Date.now() - 5000) });
    expect(await run(old)).toBeNull();
  });
});
