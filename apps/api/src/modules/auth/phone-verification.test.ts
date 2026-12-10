import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRow } from "../../db/schema";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
    SMS_MONTHLY_CAP: "100",
  });
});

const TX = { tx: true };
vi.mock("./auth.repository", () => ({
  findUserById: vi.fn(),
  isPhoneVerified: vi.fn(),
  markPhoneVerified: vi.fn(),
  withBuyerAddressLock: vi.fn(async (_userId: string, work: (tx: unknown) => unknown) => work(TX)),
  recentSends: vi.fn(),
  insertPhoneSend: vi.fn(async () => "send-1"),
  setPhoneSendOutcome: vi.fn(),
}));

const repo = await import("./auth.repository");
const { setSmsProviderForTests, SmsProviderError } = await import("./sms-provider");
const { checkPhoneCode, PHONE_LIMITS, sendPhoneCode } = await import("./phone-verification.service");

const BUYER = "00000000-0000-4000-8000-000000000001";
const PHONE = "+96891234567";
const NOW = new Date("2026-12-10T08:00:00Z");
const provider = { name: "test", send: vi.fn(async () => {}), check: vi.fn(async () => true) };
const none = { lastToPhone: null, phoneToday: 0, userToday: 0, month: 0 };

beforeEach(() => {
  vi.clearAllMocks();
  setSmsProviderForTests(provider);
  vi.mocked(repo.findUserById).mockResolvedValue({ id: BUYER, role: "buyer" } as UserRow);
  vi.mocked(repo.isPhoneVerified).mockResolvedValue(false);
  vi.mocked(repo.recentSends).mockResolvedValue(none);
  provider.send.mockResolvedValue(undefined);
  provider.check.mockResolvedValue(true);
});

describe("sendPhoneCode", () => {
  it("sends a code, logs the send under the buyer's lock, and says when a new one can be asked", async () => {
    expect(await sendPhoneCode(BUYER, "buyer", PHONE, NOW)).toEqual({ status: "sent", resendAfterSeconds: PHONE_LIMITS.resendSeconds });
    expect(repo.withBuyerAddressLock).toHaveBeenCalledWith(BUYER, expect.any(Function));
    expect(repo.insertPhoneSend).toHaveBeenCalledWith(TX, { userId: BUYER, phone: PHONE, provider: "test", at: NOW });
    expect(provider.send).toHaveBeenCalledWith(PHONE);
    expect(repo.setPhoneSendOutcome).toHaveBeenCalledWith("send-1", "sent");
  });

  it("a number the buyer already verified is not sent again (no cost)", async () => {
    vi.mocked(repo.isPhoneVerified).mockResolvedValue(true);
    expect(await sendPhoneCode(BUYER, "buyer", PHONE, NOW)).toEqual({ status: "verified", resendAfterSeconds: 0 });
    expect(provider.send).not.toHaveBeenCalled();
  });

  it("within 60 s of the last code to this number: 429, nothing sent", async () => {
    vi.mocked(repo.recentSends).mockResolvedValue({ ...none, lastToPhone: new Date(NOW.getTime() - 20_000) });
    await expect(sendPhoneCode(BUYER, "buyer", PHONE, NOW)).rejects.toMatchObject({ status: 429, details: { retryAfterSeconds: 40 } });
    expect(provider.send).not.toHaveBeenCalled();
    expect(repo.insertPhoneSend).not.toHaveBeenCalled();
  });

  it("per number per day (from any account), per buyer per day: 429, nothing sent", async () => {
    vi.mocked(repo.recentSends).mockResolvedValueOnce({ ...none, phoneToday: PHONE_LIMITS.perPhonePerDay });
    await expect(sendPhoneCode(BUYER, "buyer", PHONE, NOW)).rejects.toMatchObject({ status: 429 });
    vi.mocked(repo.recentSends).mockResolvedValueOnce({ ...none, userToday: PHONE_LIMITS.perUserPerDay });
    await expect(sendPhoneCode(BUYER, "buyer", PHONE, NOW)).rejects.toMatchObject({ status: 429 });
    expect(provider.send).not.toHaveBeenCalled();
  });

  it("monthly cap reached: 503 sms_unavailable, nothing sent", async () => {
    vi.mocked(repo.recentSends).mockResolvedValue({ ...none, month: 100 });
    await expect(sendPhoneCode(BUYER, "buyer", PHONE, NOW)).rejects.toMatchObject({ status: 503, code: "sms_unavailable" });
    expect(provider.send).not.toHaveBeenCalled();
  });

  it("provider refuses the number: 400 with a clear message; the send is marked failed (not counted)", async () => {
    provider.send.mockRejectedValueOnce(new SmsProviderError("bad", "invalid_number"));
    await expect(sendPhoneCode(BUYER, "buyer", PHONE, NOW)).rejects.toMatchObject({ status: 400 });
    expect(repo.setPhoneSendOutcome).toHaveBeenCalledWith("send-1", "failed");
  });

  it("provider down: 503", async () => {
    provider.send.mockRejectedValueOnce(new SmsProviderError("down", "unavailable"));
    await expect(sendPhoneCode(BUYER, "buyer", PHONE, NOW)).rejects.toMatchObject({ status: 503 });
  });

  it("verification off (no provider): 409, nothing sent", async () => {
    setSmsProviderForTests(null);
    await expect(sendPhoneCode(BUYER, "buyer", PHONE, NOW)).rejects.toMatchObject({ status: 409, code: "phone_verification_off" });
  });

  it("sellers and admins are refused; a buyer token on a non-buyer account is refused", async () => {
    await expect(sendPhoneCode(BUYER, "seller", PHONE, NOW)).rejects.toMatchObject({ status: 403 });
    await expect(sendPhoneCode(BUYER, "admin", PHONE, NOW)).rejects.toMatchObject({ status: 403 });
    vi.mocked(repo.findUserById).mockResolvedValue({ id: BUYER, role: "seller" } as UserRow);
    await expect(sendPhoneCode(BUYER, "buyer", PHONE, NOW)).rejects.toMatchObject({ status: 404 });
    expect(provider.send).not.toHaveBeenCalled();
  });
});

describe("checkPhoneCode", () => {
  it("right code: the number is marked verified for this buyer", async () => {
    await checkPhoneCode(BUYER, "buyer", PHONE, "123456", NOW);
    expect(provider.check).toHaveBeenCalledWith(PHONE, "123456");
    expect(repo.markPhoneVerified).toHaveBeenCalledWith(BUYER, PHONE, NOW);
  });

  it("wrong code: 400 phone_code_incorrect, nothing marked", async () => {
    provider.check.mockResolvedValueOnce(false);
    await expect(checkPhoneCode(BUYER, "buyer", PHONE, "111111", NOW)).rejects.toMatchObject({ status: 400, code: "phone_code_incorrect" });
    expect(repo.markPhoneVerified).not.toHaveBeenCalled();
  });

  it("no code waiting (expired, used, too many tries): 400 phone_code_expired", async () => {
    provider.check.mockRejectedValueOnce(new SmsProviderError("none", "no_code"));
    await expect(checkPhoneCode(BUYER, "buyer", PHONE, "123456", NOW)).rejects.toMatchObject({ status: 400, code: "phone_code_expired" });
    expect(repo.markPhoneVerified).not.toHaveBeenCalled();
  });

  it("sellers are refused; verification off is refused", async () => {
    await expect(checkPhoneCode(BUYER, "seller", PHONE, "123456", NOW)).rejects.toMatchObject({ status: 403 });
    setSmsProviderForTests(null);
    await expect(checkPhoneCode(BUYER, "buyer", PHONE, "123456", NOW)).rejects.toMatchObject({ status: 409 });
    expect(repo.markPhoneVerified).not.toHaveBeenCalled();
  });

  it("input: 6 digits only; Oman mobile only", async () => {
    const { phoneCheckCodeSchema } = await import("../../schemas");
    expect(phoneCheckCodeSchema.safeParse({ phone: "9123 4567", code: "12345" }).success).toBe(false);
    expect(phoneCheckCodeSchema.safeParse({ phone: "9123 4567", code: "12a456" }).success).toBe(false);
    expect(phoneCheckCodeSchema.safeParse({ phone: "+971 50 123 4567", code: "123456" }).success).toBe(false);
    expect(phoneCheckCodeSchema.parse({ phone: "9123 4567", code: " 123456 " })).toEqual({ phone: PHONE, code: "123456" });
  });
});
