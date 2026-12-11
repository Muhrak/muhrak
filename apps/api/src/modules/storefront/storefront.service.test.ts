import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
  });
});

vi.mock("../seller", () => ({
  getVerifiedSellerProfile: vi.fn(),
  getVerifiedSellerProfiles: vi.fn(),
  listVerifiedSellerIds: vi.fn(),
  listVerifiedSellersPage: vi.fn(),
}));
vi.mock("../catalog", () => ({
  countSellersPerCategory: vi.fn(),
  getPublishedProduct: vi.fn(),
  getSellerCatalogStats: vi.fn(),
  listPublishedProducts: vi.fn(),
  listSellerModels: vi.fn(),
  searchLiveProducts: vi.fn(),
  sellersMatchingProductText: vi.fn(),
  sellersPublishingInCategory: vi.fn(),
}));
vi.mock("../upload", () => ({ getPublicLogoUrls: vi.fn(), getPublicCoverUrls: vi.fn() }));
vi.mock("../auth", () => ({ getSellerKinds: vi.fn(), listManufacturerIds: vi.fn(), getManagedSellerIds: vi.fn(async () => new Set()) }));

const seller = await import("../seller");
const catalog = await import("../catalog");
const { getPublicCoverUrls, getPublicLogoUrls } = await import("../upload");
const auth = await import("../auth");
const { cardSummary, getDirectory, getSeller, getSellerModels, getSellerProduct, getSellerProducts, searchParts } = await import("./storefront.service");

const now = new Date("2026-11-14T12:00:00Z");
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CATEGORY = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const profile = (userId: string, verifiedDaysAgo: number) => ({
  userId,
  companyName: userId === A ? "Gulf Breaker Parts" : "Najd Equipment",
  about: "Breaker parts",
  address: null,
  mapUrl: null,
  mapPin: null,
  city: "Muscat",
  country: "OM" as const,
  brands: ["Soosan"],
  distributors: [],
  logoUploadId: `${userId.slice(0, 8)}-logo`,
  coverUploadId: userId === A ? `${userId.slice(0, 8)}-cover` : null,
  verifiedAt: new Date(now.getTime() - verifiedDaysAgo * 86_400_000),
  createdAt: new Date("2026-11-01T00:00:00Z"),
  phone: userId === A ? "+96891234567" : "+96824123456",
  website: userId === A ? "https://gulfbreaker.om" : null,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(seller.listVerifiedSellerIds).mockResolvedValue([A, B]);
  vi.mocked(seller.listVerifiedSellersPage).mockResolvedValue({ rows: [profile(A, 3), profile(B, 90)], total: 2 });
  vi.mocked(catalog.countSellersPerCategory).mockResolvedValue([{ id: CATEGORY, name: "Hydraulics", count: 1 }]);
  vi.mocked(catalog.sellersPublishingInCategory).mockResolvedValue([A]);
  vi.mocked(catalog.sellersMatchingProductText).mockResolvedValue([]);
  vi.mocked(catalog.getSellerCatalogStats).mockResolvedValue(
    new Map([[A, { productCount: 3, mainCategory: "Hydraulics", coverPhotoUrl: "https://b/public/products/p.webp", categories: [] }]]),
  );
  vi.mocked(getPublicLogoUrls).mockResolvedValue(new Map([[`${A.slice(0, 8)}-logo`, "https://b/public/logos/a.webp"]]));
  vi.mocked(getPublicCoverUrls).mockResolvedValue(new Map([[`${A.slice(0, 8)}-cover`, "https://b/public/covers/a.webp"]]));
  // B is a manufacturer (6 Dec 2026).
  vi.mocked(auth.listManufacturerIds).mockResolvedValue([B]);
  vi.mocked(auth.getSellerKinds).mockImplementation(async (ids) => new Map(ids.map((id) => [id, id === B ? "manufacturer" : "seller"] as const)));
});

describe("cardSummary", () => {
  it("keeps short text, flattens lines, and cuts long text at a word", () => {
    expect(cardSummary("Breaker parts\n\nfor Soosan")).toBe("Breaker parts for Soosan");
    expect(cardSummary("")).toBe("");
    const long = cardSummary("word ".repeat(60));
    expect(long.length).toBeLessThanOrEqual(161);
    expect(long.endsWith("word…")).toBe(true);
  });
});

describe("getDirectory", () => {
  it("lists verified sellers with counts, logo, cover and the New badge (verified < 30 days)", async () => {
    const page = await getDirectory({ sort: "name", page: 1 }, now);
    expect(page.allCount).toBe(2);
    expect(page.items[0]).toEqual({
      id: A,
      companyName: "Gulf Breaker Parts",
      city: "Muscat",
      countryName: "Oman",
      logoUrl: "https://b/public/logos/a.webp",
      productCount: 3,
      mainCategory: "Hydraulics",
      // The seller's own cover, never a product photo.
      coverPhotoUrl: "https://b/public/covers/a.webp",
      summary: "Breaker parts",
      isNew: true,
      isManufacturer: false,
      isManaged: false,
    });
    expect(page.items[1]).toMatchObject({ id: B, productCount: 0, isNew: false, logoUrl: null, coverPhotoUrl: null, isManufacturer: true });
  });

  it("filters by category and search only among VERIFIED sellers", async () => {
    await getDirectory({ sort: "name", page: 2, category: CATEGORY, q: "6020/F4" }, now);
    expect(catalog.sellersPublishingInCategory).toHaveBeenCalledWith(CATEGORY, [A, B]);
    expect(catalog.sellersMatchingProductText).toHaveBeenCalledWith("6020/F4", [A, B]);
    expect(seller.listVerifiedSellersPage).toHaveBeenCalledWith(
      expect.objectContaining({ ids: [A], q: "6020/F4", offset: 8, limit: 8 }),
    );
  });

  it("filters parts sellers or manufacturers only (6 Dec 2026), counts and category tabs included", async () => {
    const manufacturersPage = await getDirectory({ sort: "name", page: 1, kind: "manufacturer" }, now);
    expect(seller.listVerifiedSellersPage).toHaveBeenLastCalledWith(expect.objectContaining({ ids: [B] }));
    expect(catalog.countSellersPerCategory).toHaveBeenLastCalledWith([B]);
    expect(manufacturersPage.allCount).toBe(1);
    await getDirectory({ sort: "name", page: 1, kind: "seller", q: "bush" }, now);
    expect(seller.listVerifiedSellersPage).toHaveBeenLastCalledWith(expect.objectContaining({ ids: [A] }));
    expect(catalog.sellersMatchingProductText).toHaveBeenLastCalledWith("bush", [A]);
    // A category among manufacturers only: the category lookup gets manufacturers only.
    vi.mocked(catalog.sellersPublishingInCategory).mockResolvedValueOnce([]);
    await getDirectory({ sort: "name", page: 1, kind: "manufacturer", category: CATEGORY }, now);
    expect(catalog.sellersPublishingInCategory).toHaveBeenLastCalledWith(CATEGORY, [B]);
    expect(seller.listVerifiedSellersPage).toHaveBeenLastCalledWith(expect.objectContaining({ ids: [] }));
  });

  it("never returns private company data", async () => {
    const page = await getDirectory({ sort: "name", page: 1 }, now);
    const json = JSON.stringify(page);
    for (const field of ["email", "phone", "website", "vat", "documents", "crNumber"]) expect(json.toLowerCase()).not.toContain(field);
  });
});

describe("getSeller / getSellerProducts", () => {
  it("a seller who is not (or no longer) verified is a 404, products included", async () => {
    vi.mocked(seller.getVerifiedSellerProfile).mockResolvedValue(undefined);
    await expect(getSeller(A)).rejects.toMatchObject({ status: 404 });
    await expect(getSellerProducts(A, { page: 1 })).rejects.toMatchObject({ status: 404 });
    expect(catalog.listPublishedProducts).not.toHaveBeenCalled();
  });

  it("shows a verified seller's public profile without private fields", async () => {
    vi.mocked(seller.getVerifiedSellerProfile).mockResolvedValue(profile(A, 3));
    const result = await getSeller(A);
    expect(result).toMatchObject({ id: A, companyName: "Gulf Breaker Parts", countryName: "Oman", productCount: 3 });
    expect(Object.keys(result).sort()).toEqual(
      ["about", "address", "brands", "canChat", "categories", "distributors", "city", "companyName", "countryName", "id", "isManaged", "isManufacturer", "logoUrl", "mapPin", "mapUrl", "memberSince", "phone", "productCount", "verifiedSince", "website"].sort(),
    );
    // A parts seller's phone stays private (11 Dec 2026); the website shows, and buyers can chat.
    expect(result).toMatchObject({ phone: null, website: "https://gulfbreaker.om", canChat: true });
  });

  it("a parts seller without a website shows none", async () => {
    vi.mocked(seller.getVerifiedSellerProfile).mockResolvedValue({ ...profile(A, 3), website: null });
    expect(await getSeller(A)).toMatchObject({ website: null, phone: null });
  });

  it("a manufacturer's page shows its phone and website, and buyers can chat (11 Dec 2026)", async () => {
    vi.mocked(seller.getVerifiedSellerProfile).mockResolvedValue({ ...profile(B, 3), website: "https://najd.om" });
    expect(await getSeller(B)).toMatchObject({ isManufacturer: true, phone: "+96824123456", website: "https://najd.om", canChat: true });
  });

  it("a Muhrak-managed manufacturer (11 Dec 2026): no chat, not called verified, missing details empty, any country by name", async () => {
    vi.mocked(seller.getVerifiedSellerProfile).mockResolvedValue({ ...profile(B, 3), phone: "", city: "", country: "" } as never);
    vi.mocked(auth.getManagedSellerIds).mockResolvedValueOnce(new Set([B]));
    expect(await getSeller(B)).toMatchObject({ isManaged: true, canChat: false, verifiedSince: null, phone: null, city: "", countryName: "" });
    vi.mocked(seller.getVerifiedSellerProfile).mockResolvedValue({ ...profile(B, 3), country: "KR" } as never);
    vi.mocked(auth.getManagedSellerIds).mockResolvedValueOnce(new Set([B]));
    expect(await getSeller(B)).toMatchObject({ isManaged: true, countryName: "South Korea" });
  });

  it("a manufacturer without a website shows none", async () => {
    vi.mocked(seller.getVerifiedSellerProfile).mockResolvedValue(profile(B, 3));
    expect(await getSeller(B)).toMatchObject({ website: null, phone: "+96824123456" });
  });

  it("pages a verified seller's live products", async () => {
    vi.mocked(seller.getVerifiedSellerProfile).mockResolvedValue(profile(A, 3));
    vi.mocked(catalog.listPublishedProducts).mockResolvedValue({ items: [], total: 0 });
    await getSellerProducts(A, { page: 3, category: CATEGORY });
    expect(catalog.listPublishedProducts).toHaveBeenCalledWith({ sellerUserId: A, categoryId: CATEGORY, filters: { partSource: undefined, condition: undefined, brand: undefined, make: undefined, availability: undefined }, page: 3, pageSize: 8 });
  });
});

describe("store Distributor list and Model list (8 Dec 2026)", () => {
  it("shows the distributors the seller published", async () => {
    const distributors = [{ name: "Muscat Hydraulics", country: "OM" as const, city: "Sohar", phone: null, email: "sales@mh.om", website: "https://mh.om" }];
    vi.mocked(seller.getVerifiedSellerProfile).mockResolvedValue({ ...profile(A, 3), distributors });
    expect((await getSeller(A)).distributors).toEqual(distributors);
  });

  it("a store that is not public has no Model list (404, nothing read)", async () => {
    vi.mocked(seller.getVerifiedSellerProfile).mockResolvedValue(undefined);
    await expect(getSellerModels(A, { page: 1 })).rejects.toMatchObject({ status: 404 });
    expect(catalog.listSellerModels).not.toHaveBeenCalled();
  });

  it("pages a verified store's Model list with the search", async () => {
    vi.mocked(seller.getVerifiedSellerProfile).mockResolvedValue(profile(A, 3));
    vi.mocked(catalog.listSellerModels).mockResolvedValue({ items: [], total: 0 });
    expect(await getSellerModels(A, { page: 2, q: "ta1l" })).toEqual({ items: [], total: 0, page: 2, pageSize: 300 });
    expect(catalog.listSellerModels).toHaveBeenCalledWith({ sellerUserId: A, q: "ta1l", page: 2, pageSize: 300 });
  });
});

describe("searchParts", () => {
  const match = (sellerUserId: string, productId: string) => ({
    productId,
    sellerUserId,
    name: "Front head bushing",
    partNumber: "15-FB-02",
    brand: null,
    condition: "new" as const,
    categoryName: "Hydraulics",
    fitment: null,
    price: { amountMinor: 46000, currency: "OMR" as const },
    unit: "piece" as const,
    unitsPerPack: 1,
    minOrderQuantity: 1,
    partSource: "genuine" as const,
    stockQuantity: 3,
    availability: "in_stock" as const,
    leadTimeDays: null,
    photoUrl: null,
    match: "exact" as const,
  });

  it("searches only among VERIFIED sellers and shows only public seller fields", async () => {
    vi.mocked(catalog.searchLiveProducts).mockResolvedValue({ items: [match(A, CATEGORY)], total: 1 });
    vi.mocked(seller.getVerifiedSellerProfiles).mockResolvedValue(new Map([[A, profile(A, 3)]]));
    const result = await searchParts({ q: "15-FB-02", page: 2 });
    expect(catalog.searchLiveProducts).toHaveBeenCalledWith({ text: "15-FB-02", categoryId: null, filters: { partSource: undefined, condition: undefined, brand: undefined, make: undefined, availability: undefined }, sellerIds: [A, B], page: 2, pageSize: 20 });
    expect(result.items[0]?.seller).toEqual({ id: A, companyName: "Gulf Breaker Parts", city: "Muscat", countryName: "Oman", isManufacturer: false });
    expect(JSON.stringify(result)).not.toContain("sellerUserId");
  });

  it("leaves out a product whose seller lost verification between the two reads", async () => {
    vi.mocked(catalog.searchLiveProducts).mockResolvedValue({ items: [match(A, CATEGORY), match(B, CATEGORY)], total: 2 });
    vi.mocked(seller.getVerifiedSellerProfiles).mockResolvedValue(new Map([[A, profile(A, 3)]]));
    const result = await searchParts({ q: "bushing", page: 1 });
    expect(result.items.map((item) => item.seller.id)).toEqual([A]);
  });
});

describe("getSellerProduct (public product page)", () => {
  const PRODUCT = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const detail = {
    id: PRODUCT,
    name: "Breather Filter",
    partNumbers: ["15-FB-13"],
    brand: null,
    partSource: "other" as const,
    categoryName: "Filters",
    condition: "new" as const,
    price: { amountMinor: 3750, currency: "OMR" as const },
    unit: "piece" as const,
    unitsPerPack: 1,
    minOrderQuantity: 1,
    stockQuantity: 12,
    availability: "in_stock" as const,
    leadTimeDays: null,
    warrantyMonths: null,
    originCountry: null,
    weightGrams: null,
    dimensionsMm: null,
    description: "Fits Volvo",
    fitments: ["Volvo EC210"],
    photoUrls: ["https://b/public/products/p.webp"],
    isNew: true,
  };

  it("returns the live product with the seller's public name, place and logo only", async () => {
    vi.mocked(seller.getVerifiedSellerProfile).mockResolvedValue(profile(A, 3) as never);
    vi.mocked(catalog.getPublishedProduct).mockResolvedValue(detail);
    const result = await getSellerProduct(A, PRODUCT);
    expect(catalog.getPublishedProduct).toHaveBeenCalledWith(A, PRODUCT);
    expect(result.product.name).toBe("Breather Filter");
    expect(result.seller).toEqual({ id: A, companyName: "Gulf Breaker Parts", city: "Muscat", countryName: "Oman", logoUrl: "https://b/public/logos/a.webp", isManufacturer: false, isManaged: false });
    expect(JSON.stringify(result)).not.toMatch(/phone|email|vat|website/i);
  });

  it("a seller that is not verified: 404, the product is not even looked up", async () => {
    vi.mocked(seller.getVerifiedSellerProfile).mockResolvedValue(undefined as never);
    await expect(getSellerProduct(A, PRODUCT)).rejects.toMatchObject({ status: 404 });
    expect(catalog.getPublishedProduct).not.toHaveBeenCalled();
  });

  it("not published, or another seller's product (id read through the wrong seller): 404", async () => {
    vi.mocked(seller.getVerifiedSellerProfile).mockResolvedValue(profile(B, 3) as never);
    vi.mocked(catalog.getPublishedProduct).mockResolvedValue(undefined);
    await expect(getSellerProduct(B, PRODUCT)).rejects.toMatchObject({ status: 404, message: "Product not found" });
  });
});
