import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BuyerAddressRow, UserRow } from "../../db/schema";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
    WEB_APP_URL: "https://muhrak.example",
  });
});

vi.mock("./auth.repository", () => ({
  findUserById: vi.fn(),
  findBuyerAddress: vi.fn(),
  upsertBuyerAddress: vi.fn(),
  deleteBuyerAddress: vi.fn(),
}));

const repo = await import("./auth.repository");
const { getSavedAddress, removeSavedAddress, saveSavedAddress } = await import("./auth.service");
const { savedAddressInputSchema } = await import("../../schemas");

const BUYER_ID = "00000000-0000-4000-8000-000000000001";
const buyer = { id: BUYER_ID, role: "buyer", fullName: "Ali Said", email: "a@example.test" } as UserRow;
const NOW = new Date("2026-12-10T08:00:00Z");

const valid = {
  recipientName: "  Ali Said ",
  phone: "+968 9123 4567",
  addressLine: "Building 12, Way 3021, Al Khoud",
  notes: "",
  city: "Muscat",
  country: "OM",
};

function row(extra: Partial<BuyerAddressRow> = {}): BuyerAddressRow {
  return {
    userId: BUYER_ID,
    recipientName: "Ali Said",
    phone: "+968 9123 4567",
    addressLine: "Building 12, Way 3021, Al Khoud",
    notes: null,
    city: "Muscat",
    country: "OM",
    createdAt: NOW,
    updatedAt: NOW,
    ...extra,
  };
}

beforeEach(() => vi.clearAllMocks());

describe("saved delivery address", () => {
  it("a buyer saves their address: trimmed, empty notes stored as null, written for their own id only", async () => {
    vi.mocked(repo.findUserById).mockResolvedValue(buyer);
    vi.mocked(repo.upsertBuyerAddress).mockResolvedValue(row());
    const saved = await saveSavedAddress(BUYER_ID, "buyer", savedAddressInputSchema.parse(valid), NOW);
    expect(repo.upsertBuyerAddress).toHaveBeenCalledWith(
      BUYER_ID,
      { recipientName: "Ali Said", phone: "+968 9123 4567", addressLine: "Building 12, Way 3021, Al Khoud", notes: null, city: "Muscat", country: "OM" },
      NOW,
    );
    expect(saved).toMatchObject({ recipientName: "Ali Said", country: "OM", notes: null, updatedAt: NOW.toISOString() });
  });

  it("reads the buyer's own address, or null when none is saved", async () => {
    vi.mocked(repo.findBuyerAddress).mockResolvedValueOnce(row()).mockResolvedValueOnce(undefined);
    expect(await getSavedAddress(BUYER_ID, "buyer")).toMatchObject({ city: "Muscat" });
    expect(await getSavedAddress(BUYER_ID, "buyer")).toBeNull();
    expect(repo.findBuyerAddress).toHaveBeenCalledWith(BUYER_ID);
  });

  it("sellers and admins are refused (buyer side only), nothing read or written", async () => {
    for (const role of ["seller", "admin"] as const) {
      await expect(getSavedAddress(BUYER_ID, role)).rejects.toMatchObject({ status: 403 });
      await expect(saveSavedAddress(BUYER_ID, role, savedAddressInputSchema.parse(valid))).rejects.toMatchObject({ status: 403 });
      await expect(removeSavedAddress(BUYER_ID, role)).rejects.toMatchObject({ status: 403 });
    }
    expect(repo.findBuyerAddress).not.toHaveBeenCalled();
    expect(repo.upsertBuyerAddress).not.toHaveBeenCalled();
    expect(repo.deleteBuyerAddress).not.toHaveBeenCalled();
  });

  it("a buyer token whose account is not a buyer (wrong side) writes nothing", async () => {
    vi.mocked(repo.findUserById).mockResolvedValue({ ...buyer, role: "seller" } as UserRow);
    await expect(saveSavedAddress(BUYER_ID, "buyer", savedAddressInputSchema.parse(valid))).rejects.toMatchObject({ status: 404 });
    expect(repo.upsertBuyerAddress).not.toHaveBeenCalled();
  });

  it("remove clears only the buyer's own address", async () => {
    await removeSavedAddress(BUYER_ID, "buyer");
    expect(repo.deleteBuyerAddress).toHaveBeenCalledWith(BUYER_ID);
  });

  it("input: GCC country only, phone format, lengths, plain text, no extra fields kept", () => {
    expect(savedAddressInputSchema.safeParse({ ...valid, country: "US" }).success).toBe(false);
    expect(savedAddressInputSchema.safeParse({ ...valid, phone: "call me" }).success).toBe(false);
    expect(savedAddressInputSchema.safeParse({ ...valid, city: "M" }).success).toBe(false);
    expect(savedAddressInputSchema.safeParse({ ...valid, addressLine: "x".repeat(201) }).success).toBe(false);
    expect(savedAddressInputSchema.safeParse({ ...valid, notes: "x".repeat(301) }).success).toBe(false);
    expect(savedAddressInputSchema.safeParse({ ...valid, city: "Mus\u0000cat" }).success).toBe(false);
    const parsed = savedAddressInputSchema.parse({ ...valid, userId: "someone-else" }) as Record<string, unknown>;
    expect(parsed.userId).toBeUndefined();
  });
});
