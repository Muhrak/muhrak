import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BuyerDeliveryAddressRow, UserRow } from "../../db/schema";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
    WEB_APP_URL: "https://muhrak.example",
  });
});

const TX = { tx: true };
vi.mock("./auth.repository", () => ({
  findUserById: vi.fn(),
  listBuyerAddresses: vi.fn(),
  findBuyerAddress: vi.fn(),
  withBuyerAddressLock: vi.fn(async (_userId: string, work: (tx: unknown) => unknown) => work(TX)),
  insertBuyerAddress: vi.fn(),
  updateBuyerAddress: vi.fn(),
  setDefaultBuyerAddress: vi.fn(),
  deleteBuyerAddress: vi.fn(),
  listVerifiedPhones: vi.fn(async () => new Set<string>()),
  isPhoneVerified: vi.fn(async () => true),
}));

const repo = await import("./auth.repository");
const { setSmsProviderForTests } = await import("./sms-provider");
const { fakeSmsProvider } = await import("./providers/fake-sms");
const { createAddress, deleteAddress, getAddressForOrder, listAddresses, setDefaultAddress, updateAddress } = await import("./auth.service");
const { addressInputSchema, formatOmanMobile, omanMobileSchema } = await import("../../schemas");

const BUYER = "00000000-0000-4000-8000-000000000001";
const A1 = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const A2 = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const NOW = new Date("2026-12-10T08:00:00Z");
const buyer = { id: BUYER, role: "buyer", fullName: "Ali Said", email: "a@example.test" } as UserRow;

const valid = {
  label: " Home ",
  recipientName: "Ali Said",
  phone: "9123 4567",
  governorate: "muscat",
  wilayat: "As Seeb",
  area: "Al Khoud 6",
  way: "Way 3021",
  building: "House 12",
  landmark: "",
};
const parsed = () => addressInputSchema.parse(valid);

function row(id: string, extra: Partial<BuyerDeliveryAddressRow> = {}): BuyerDeliveryAddressRow {
  return {
    id,
    userId: BUYER,
    label: "Home",
    recipientName: "Ali Said",
    phone: "+96891234567",
    governorate: "muscat",
    wilayat: "As Seeb",
    area: "Al Khoud 6",
    way: "Way 3021",
    building: "House 12",
    landmark: null,
    country: "OM",
    isDefault: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...extra,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  setSmsProviderForTests(null);
  vi.mocked(repo.isPhoneVerified).mockResolvedValue(true);
  vi.mocked(repo.findUserById).mockResolvedValue(buyer);
  vi.mocked(repo.insertBuyerAddress).mockImplementation(async (_tx, _user, _values, isDefault) => row(A1, { isDefault }));
});

describe("buyer delivery addresses", () => {
  it("the first address becomes the default; values are normalised (+968 phone, trimmed, empty -> null)", async () => {
    vi.mocked(repo.listBuyerAddresses).mockResolvedValue([]);
    const address = await createAddress(BUYER, "buyer", parsed(), NOW);
    expect(repo.insertBuyerAddress).toHaveBeenCalledWith(
      TX,
      BUYER,
      { label: "Home", recipientName: "Ali Said", phone: "+96891234567", governorate: "muscat", wilayat: "As Seeb", area: "Al Khoud 6", way: "Way 3021", building: "House 12", landmark: null },
      true,
      NOW,
    );
    expect(address.isDefault).toBe(true);
  });

  it("a second address is not the default", async () => {
    vi.mocked(repo.listBuyerAddresses).mockResolvedValue([row(A1, { isDefault: true })]);
    await createAddress(BUYER, "buyer", parsed(), NOW);
    expect(vi.mocked(repo.insertBuyerAddress).mock.calls[0]?.[3]).toBe(false);
  });

  it("a fourth address is refused (409 address_limit_reached), counted under the buyer's lock", async () => {
    vi.mocked(repo.listBuyerAddresses).mockResolvedValue([row(A1), row(A2), row("aaaaaaaa-aaaa-4aaa-8aaa-000000000003")]);
    await expect(createAddress(BUYER, "buyer", parsed(), NOW)).rejects.toMatchObject({ status: 409, code: "address_limit_reached" });
    expect(repo.withBuyerAddressLock).toHaveBeenCalledWith(BUYER, expect.any(Function));
    expect(repo.listBuyerAddresses).toHaveBeenCalledWith(BUYER, TX);
    expect(repo.insertBuyerAddress).not.toHaveBeenCalled();
  });

  it("list returns the buyer's own addresses and the limit", async () => {
    vi.mocked(repo.listBuyerAddresses).mockResolvedValue([row(A1, { isDefault: true })]);
    const result = await listAddresses(BUYER, "buyer");
    expect(repo.listBuyerAddresses).toHaveBeenCalledWith(BUYER);
    expect(result).toMatchObject({ limit: 3, verificationRequired: false, items: [{ id: A1, isDefault: true, phone: "+96891234567", phoneVerified: false }] });
  });

  it("another buyer's address id: update, default and delete all answer 404 and change nothing", async () => {
    vi.mocked(repo.updateBuyerAddress).mockResolvedValue(undefined);
    vi.mocked(repo.findBuyerAddress).mockResolvedValue(undefined);
    setSmsProviderForTests(fakeSmsProvider);
    await expect(updateAddress(BUYER, "buyer", A2, parsed(), NOW)).rejects.toMatchObject({ status: 404 });
    await expect(setDefaultAddress(BUYER, "buyer", A2, NOW)).rejects.toMatchObject({ status: 404 });
    await expect(deleteAddress(BUYER, "buyer", A2, NOW)).rejects.toMatchObject({ status: 404 });
    expect(repo.updateBuyerAddress).not.toHaveBeenCalled();
    expect(repo.setDefaultBuyerAddress).not.toHaveBeenCalled();
    expect(repo.deleteBuyerAddress).not.toHaveBeenCalled();
  });

  it("removing the default makes the oldest remaining address the default", async () => {
    vi.mocked(repo.findBuyerAddress).mockResolvedValue(row(A1, { isDefault: true }));
    vi.mocked(repo.listBuyerAddresses).mockResolvedValue([row(A2)]);
    await deleteAddress(BUYER, "buyer", A1, NOW);
    expect(repo.deleteBuyerAddress).toHaveBeenCalledWith(TX, BUYER, A1);
    expect(repo.setDefaultBuyerAddress).toHaveBeenCalledWith(TX, BUYER, A2, NOW);
  });

  it("removing a non-default address leaves the default alone", async () => {
    vi.mocked(repo.findBuyerAddress).mockResolvedValue(row(A2));
    await deleteAddress(BUYER, "buyer", A2, NOW);
    expect(repo.setDefaultBuyerAddress).not.toHaveBeenCalled();
  });

  it("sellers and admins are refused (buyer side only), nothing read or written", async () => {
    for (const role of ["seller", "admin"] as const) {
      await expect(listAddresses(BUYER, role)).rejects.toMatchObject({ status: 403 });
      await expect(createAddress(BUYER, role, parsed())).rejects.toMatchObject({ status: 403 });
      await expect(updateAddress(BUYER, role, A1, parsed())).rejects.toMatchObject({ status: 403 });
      await expect(setDefaultAddress(BUYER, role, A1)).rejects.toMatchObject({ status: 403 });
      await expect(deleteAddress(BUYER, role, A1)).rejects.toMatchObject({ status: 403 });
    }
    expect(repo.listBuyerAddresses).not.toHaveBeenCalled();
    expect(repo.withBuyerAddressLock).not.toHaveBeenCalled();
  });

  it("a buyer token whose account is not a buyer writes nothing", async () => {
    vi.mocked(repo.findUserById).mockResolvedValue({ ...buyer, role: "seller" } as UserRow);
    await expect(createAddress(BUYER, "buyer", parsed())).rejects.toMatchObject({ status: 404 });
    expect(repo.insertBuyerAddress).not.toHaveBeenCalled();
  });

  it("for an order: the buyer's own address as delivery lines; someone else's id gives null", async () => {
    vi.mocked(repo.findBuyerAddress).mockResolvedValueOnce(row(A1, { landmark: "Near the mosque" })).mockResolvedValueOnce(undefined);
    expect(await getAddressForOrder(BUYER, A1)).toEqual({
      status: "ok",
      delivery: {
        recipientName: "Ali Said",
        phone: "+968 9123 4567",
        addressLine: "House 12, Way 3021, Al Khoud 6, As Seeb, Muscat",
        notes: "Near the mosque",
      },
    });
    expect(await getAddressForOrder(BUYER, A2)).toBeNull();
    expect(repo.findBuyerAddress).toHaveBeenCalledWith(BUYER, A2);
  });
});

describe("verified mobile required (SMS verification on)", () => {
  beforeEach(() => setSmsProviderForTests(fakeSmsProvider));

  it("an address with an unverified mobile cannot be added (400 phone_not_verified, nothing written)", async () => {
    vi.mocked(repo.isPhoneVerified).mockResolvedValue(false);
    await expect(createAddress(BUYER, "buyer", parsed(), NOW)).rejects.toMatchObject({ status: 400, code: "phone_not_verified" });
    expect(repo.isPhoneVerified).toHaveBeenCalledWith(BUYER, "+96891234567");
    expect(repo.insertBuyerAddress).not.toHaveBeenCalled();
  });

  it("nor changed to an unverified mobile", async () => {
    vi.mocked(repo.findBuyerAddress).mockResolvedValue(row(A1));
    vi.mocked(repo.isPhoneVerified).mockResolvedValue(false);
    await expect(updateAddress(BUYER, "buyer", A1, parsed(), NOW)).rejects.toMatchObject({ status: 400, code: "phone_not_verified" });
    expect(repo.updateBuyerAddress).not.toHaveBeenCalled();
  });

  it("a verified mobile: the address is added and marked verified", async () => {
    vi.mocked(repo.listBuyerAddresses).mockResolvedValue([]);
    const address = await createAddress(BUYER, "buyer", parsed(), NOW);
    expect(address.phoneVerified).toBe(true);
  });

  it("an order cannot use an address whose mobile is not verified", async () => {
    vi.mocked(repo.findBuyerAddress).mockResolvedValue(row(A1));
    vi.mocked(repo.isPhoneVerified).mockResolvedValue(false);
    expect(await getAddressForOrder(BUYER, A1)).toEqual({ status: "phone_not_verified" });
  });

  it("the list says verification is required and which numbers are verified", async () => {
    vi.mocked(repo.listBuyerAddresses).mockResolvedValue([row(A1), row(A2, { phone: "+96871234567" })]);
    vi.mocked(repo.listVerifiedPhones).mockResolvedValue(new Set(["+96891234567"]));
    const result = await listAddresses(BUYER, "buyer");
    expect(result.verificationRequired).toBe(true);
    expect(result.items.map((item) => item.phoneVerified)).toEqual([true, false]);
  });
});

describe("Oman address input", () => {
  it("phone: Oman mobile only, 8 digits starting with 7 or 9, stored as +968…", () => {
    expect(omanMobileSchema.parse("9123 4567")).toBe("+96891234567");
    expect(omanMobileSchema.parse("+968 7123-4567")).toBe("+96871234567");
    expect(omanMobileSchema.parse("00968 91234567")).toBe("+96891234567");
    for (const bad of ["2412 3456", "912345", "+971 50 123 4567", "9123 45678", "call me"]) expect(omanMobileSchema.safeParse(bad).success).toBe(false);
    expect(formatOmanMobile("+96891234567")).toBe("+968 9123 4567");
  });

  it("wilayat must belong to the governorate; governorate must be one of the 11", () => {
    expect(addressInputSchema.safeParse({ ...valid, wilayat: "Salalah" }).success).toBe(false);
    expect(addressInputSchema.safeParse({ ...valid, governorate: "dubai" }).success).toBe(false);
    expect(addressInputSchema.safeParse({ ...valid, governorate: "dhofar", wilayat: "Salalah" }).success).toBe(true);
  });

  it("lengths, plain text, required fields; extra fields dropped", () => {
    expect(addressInputSchema.safeParse({ ...valid, building: "" }).success).toBe(false);
    expect(addressInputSchema.safeParse({ ...valid, area: "x".repeat(81) }).success).toBe(false);
    expect(addressInputSchema.safeParse({ ...valid, landmark: "x".repeat(301) }).success).toBe(false);
    expect(addressInputSchema.safeParse({ ...valid, area: "Al\u0000Khoud" }).success).toBe(false);
    const result = addressInputSchema.parse({ ...valid, userId: "someone-else", isDefault: true }) as Record<string, unknown>;
    expect(result.userId).toBeUndefined();
    expect(result.isDefault).toBeUndefined();
  });
});
