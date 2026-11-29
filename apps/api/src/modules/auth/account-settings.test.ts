import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRow } from "../../db/schema";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
    WEB_APP_URL: "https://muhrak.example",
  });
});

vi.mock("./auth.repository", () => ({
  findUserById: vi.fn(),
  updateUserFullName: vi.fn(),
  updateUserPassword: vi.fn(),
  revokeAllRefreshTokensForUser: vi.fn(),
  insertRefreshToken: vi.fn(),
}));
vi.mock("./password", () => ({ verifyPassword: vi.fn(), hashPassword: vi.fn(async (value: string) => `hash(${value})`) }));
vi.mock("../notification", () => ({ sendPasswordChangedEmail: vi.fn() }));

const repo = await import("./auth.repository");
const { verifyPassword } = await import("./password");
const { sendPasswordChangedEmail } = await import("../notification");
const { changePassword, signOutEverywhere, updateProfile } = await import("./auth.service");
const { changePasswordSchema, updateProfileSchema } = await import("../../schemas");

let n = 0;
function user(role: UserRow["role"] = "buyer", extra: Partial<UserRow> = {}): UserRow {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    email: `b${n}@example.test`,
    fullName: "Old Name",
    role,
    passwordHash: "scrypt$00$00",
    emailVerifiedAt: new Date(),
    createdAt: new Date("2026-11-01T00:00:00Z"),
    updatedAt: new Date("2026-11-01T00:00:00Z"),
    ...extra,
  } as UserRow;
}

const input = (extra: object = {}) => changePasswordSchema.parse({ role: "buyer", currentPassword: "old-password-1", newPassword: "new-password-22", ...extra });

beforeEach(() => vi.clearAllMocks());

describe("updateProfile", () => {
  it("changes the name of the signed-in buyer", async () => {
    const me = user();
    vi.mocked(repo.findUserById).mockResolvedValue(me);
    vi.mocked(repo.updateUserFullName).mockResolvedValue({ ...me, fullName: "New Name" });
    const result = await updateProfile(me.id, "buyer", { fullName: "New Name" });
    expect(result.fullName).toBe("New Name");
    expect(repo.updateUserFullName).toHaveBeenCalledWith(me.id, "New Name");
  });

  it("same name: nothing written", async () => {
    const me = user();
    vi.mocked(repo.findUserById).mockResolvedValue(me);
    await updateProfile(me.id, "buyer", { fullName: "Old Name" });
    expect(repo.updateUserFullName).not.toHaveBeenCalled();
  });

  it("a token of the wrong side (account is a seller, token says buyer) is refused", async () => {
    const seller = user("seller");
    vi.mocked(repo.findUserById).mockResolvedValue(seller);
    await expect(updateProfile(seller.id, "buyer", { fullName: "X Y" })).rejects.toMatchObject({ status: 404 });
    expect(repo.updateUserFullName).not.toHaveBeenCalled();
  });

  it("admins cannot use it", async () => {
    await expect(updateProfile(user("admin").id, "admin", { fullName: "X Y" })).rejects.toMatchObject({ status: 403 });
  });

  it("input: trimmed, 2-120 characters, no control characters, no other fields", () => {
    expect(updateProfileSchema.parse({ fullName: "  Ali Said  " })).toEqual({ fullName: "Ali Said" });
    expect(updateProfileSchema.safeParse({ fullName: "A" }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ fullName: "x".repeat(121) }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ fullName: "Ali\u0000Said" }).success).toBe(false);
    expect(updateProfileSchema.parse({ fullName: "Ali Said", email: "evil@example.test", role: "admin" })).toEqual({ fullName: "Ali Said" });
  });
});

describe("changePassword", () => {
  it("right current password: new hash saved, EVERY session signed out, owner emailed, this device gets a new session", async () => {
    const me = user();
    vi.mocked(repo.findUserById).mockResolvedValue(me);
    vi.mocked(verifyPassword).mockResolvedValue(true);
    const session = await changePassword(me.id, "buyer", input());
    expect(repo.updateUserPassword).toHaveBeenCalledWith(me.id, "hash(new-password-22)");
    expect(repo.revokeAllRefreshTokensForUser).toHaveBeenCalledWith(me.id);
    // The new session is issued AFTER the old ones are revoked.
    expect(vi.mocked(repo.revokeAllRefreshTokensForUser).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(repo.insertRefreshToken).mock.invocationCallOrder[0]!);
    expect(sendPasswordChangedEmail).toHaveBeenCalledWith(expect.objectContaining({ to: me.email, resetUrl: "https://muhrak.example/buyer/login" }));
    expect(session.user.id).toBe(me.id);
    expect(session.refreshToken).toBeTruthy();
  });

  it("wrong current password: 403 password_incorrect, nothing changed", async () => {
    const me = user();
    vi.mocked(repo.findUserById).mockResolvedValue(me);
    vi.mocked(verifyPassword).mockResolvedValue(false);
    await expect(changePassword(me.id, "buyer", input())).rejects.toMatchObject({ status: 403, code: "password_incorrect" });
    expect(repo.updateUserPassword).not.toHaveBeenCalled();
    expect(repo.revokeAllRefreshTokensForUser).not.toHaveBeenCalled();
  });

  it("locked after 5 wrong tries, even with the right password", async () => {
    const me = user();
    vi.mocked(repo.findUserById).mockResolvedValue(me);
    vi.mocked(verifyPassword).mockResolvedValue(false);
    for (let i = 0; i < 5; i += 1) await changePassword(me.id, "buyer", input()).catch(() => undefined);
    vi.mocked(verifyPassword).mockResolvedValue(true);
    await expect(changePassword(me.id, "buyer", input())).rejects.toMatchObject({ status: 429 });
    expect(repo.updateUserPassword).not.toHaveBeenCalled();
  });

  it("body side differs from the token side: refused before anything is checked", async () => {
    const me = user("seller");
    await expect(changePassword(me.id, "seller", input({ role: "buyer" }))).rejects.toMatchObject({ status: 403 });
    expect(verifyPassword).not.toHaveBeenCalled();
  });

  it("a seller account cannot change its password through a buyer token", async () => {
    const seller = user("seller");
    vi.mocked(repo.findUserById).mockResolvedValue(seller);
    vi.mocked(verifyPassword).mockResolvedValue(true);
    await expect(changePassword(seller.id, "buyer", input())).rejects.toMatchObject({ status: 403 });
    expect(repo.updateUserPassword).not.toHaveBeenCalled();
  });

  it("the email failing does not undo the change", async () => {
    const me = user();
    vi.mocked(repo.findUserById).mockResolvedValue(me);
    vi.mocked(verifyPassword).mockResolvedValue(true);
    vi.mocked(sendPasswordChangedEmail).mockRejectedValueOnce(new Error("queue down"));
    await expect(changePassword(me.id, "buyer", input())).resolves.toMatchObject({ user: { id: me.id } });
  });

  it("input: new password at least 10 characters and different from the current one", () => {
    expect(changePasswordSchema.safeParse({ role: "buyer", currentPassword: "x", newPassword: "short" }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ role: "buyer", currentPassword: "same-password-1", newPassword: "same-password-1" }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ role: "admin", currentPassword: "x", newPassword: "long-enough-1" }).success).toBe(false);
  });
});

describe("signOutEverywhere", () => {
  it("revokes every session of the account", async () => {
    const me = user();
    await signOutEverywhere(me.id, "buyer");
    expect(repo.revokeAllRefreshTokensForUser).toHaveBeenCalledWith(me.id);
  });

  it("not for admins", async () => {
    await expect(signOutEverywhere(user("admin").id, "admin")).rejects.toMatchObject({ status: 403 });
    expect(repo.revokeAllRefreshTokensForUser).not.toHaveBeenCalled();
  });
});
