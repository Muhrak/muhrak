import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SellerProfileRow } from "../../db/schema";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
  });
});

const OK = "00000000-0000-4000-8000-000000000001";
const SUSPENDED = "00000000-0000-4000-8000-000000000002";

vi.mock("./seller.repository", () => ({
  findProfile: vi.fn(),
  findVerifiedProfile: vi.fn(),
  findVerifiedSellerIds: vi.fn(async () => [OK, SUSPENDED]),
  findProfilesByIds: vi.fn(),
  listVerifiedProfiles: vi.fn(async () => []),
  countVerifiedProfiles: vi.fn(async () => 0),
}));
vi.mock("../upload", () => ({}));
vi.mock("../audit", () => ({ recordAudit: vi.fn() }));
vi.mock("../notification", () => ({}));
vi.mock("../auth", () => ({
  isManagedSeller: vi.fn(async () => false),
  getManagedSellerIds: vi.fn(async () => new Set()),
  getUsersByIds: vi.fn(),
  isUserSuspended: vi.fn(async (id: string) => id === SUSPENDED),
  getSuspendedUserIds: vi.fn(async (ids: string[] | null = null) => new Set((ids ?? [SUSPENDED]).filter((id) => id === SUSPENDED))),
}));

const repo = await import("./seller.repository");
const svc = await import("./seller.service");

const profile = (userId: string) => ({ userId, verificationStatus: "approved", companyName: "Co", about: "", city: "Muscat", country: "OM", brands: [], logoUploadId: null, reviewedAt: new Date(), createdAt: new Date(), vatRegistered: false }) as unknown as SellerProfileRow;

beforeEach(() => vi.clearAllMocks());

describe("a suspended seller is hidden from buyers (29 Nov 2026)", () => {
  it("cannot sell, be quoted for or get quote requests", async () => {
    vi.mocked(repo.findProfile).mockImplementation(async (id) => profile(id));
    expect(await svc.isSellerVerified(OK)).toBe(true);
    expect(await svc.isSellerVerified(SUSPENDED)).toBe(false);
    expect(await svc.getSellerForQuote(SUSPENDED)).toBeUndefined();
  });

  it("is left out of the directory, product results and the store page", async () => {
    expect(await svc.listVerifiedSellerIds()).toEqual([OK]);
    vi.mocked(repo.findProfilesByIds).mockResolvedValue([profile(OK), profile(SUSPENDED)]);
    expect([...(await svc.getVerifiedSellerProfiles([OK, SUSPENDED])).keys()]).toEqual([OK]);
    vi.mocked(repo.findVerifiedProfile).mockImplementation(async (id) => profile(id));
    expect(await svc.getVerifiedSellerProfile(SUSPENDED)).toBeUndefined();
    expect(await svc.getVerifiedSellerProfile(OK)).toBeDefined();
    await svc.listVerifiedSellersPage({ ids: null, q: null, alsoMatchingIds: [], sort: "name", offset: 0, limit: 10 });
    expect(vi.mocked(repo.listVerifiedProfiles).mock.calls[0]![0]).toMatchObject({ excludeIds: [SUSPENDED] });
    expect(vi.mocked(repo.countVerifiedProfiles).mock.calls[0]![0]).toMatchObject({ excludeIds: [SUSPENDED] });
  });
});
