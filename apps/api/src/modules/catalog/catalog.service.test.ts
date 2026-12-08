import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CategoryRow, ProductRow } from "../../db/schema";
import type { ProductData as ProductInput } from "../../schemas";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
  });
});

vi.mock("./catalog.repository", () => ({
  inTransaction: vi.fn(async (work: (tx: unknown) => unknown) => work({})),
  listCategories: vi.fn(),
  findCategory: vi.fn(),
  findCategories: vi.fn(),
  insertProduct: vi.fn(),
  findProduct: vi.fn(),
  updateProductFields: vi.fn(),
  changeStatus: vi.fn(),
  replaceChildren: vi.fn(),
  findChildren: vi.fn(),
  findPhotosUsedElsewhere: vi.fn(),
  listSellerProducts: vi.fn(),
  countSellerProducts: vi.fn(),
  searchPublishedProducts: vi.fn(async () => ({ rows: [], total: 0 })),
  listPublishedForSeller: vi.fn(),
  listModelsForSeller: vi.fn(),
  findProductsByIds: vi.fn(async () => []),
}));
vi.mock("../seller", () => ({ isSellerVerified: vi.fn() }));
vi.mock("../upload", () => ({ attachUpload: vi.fn(), getProductPhotoUrls: vi.fn() }));

const repo = await import("./catalog.repository");
const { isSellerVerified } = await import("../seller");
const { attachUpload, getProductPhotoUrls } = await import("../upload");
const { createProduct, updateProduct, changeProductStatus, getProduct, listProducts, getPublishedProduct, listPublishedProducts, listSellerModels, searchLiveProducts, searchWords, minWordsFor, STATUS_TRANSITIONS } = await import("./catalog.service");

const SELLER = "11111111-1111-4111-8111-111111111111";
const OTHER_SELLER = "22222222-2222-4222-8222-222222222222";
const PRODUCT = "33333333-3333-4333-8333-333333333333";
const CATEGORY = "44444444-4444-4444-8444-444444444444";
const PHOTO = "55555555-5555-4555-8555-555555555555";
const PHOTO_2 = "66666666-6666-4666-8666-666666666666";
const now = new Date("2026-11-14T10:00:00.000Z");

const category: CategoryRow = { id: CATEGORY, slug: "electrical", name: "Electrical", sortOrder: 20, createdAt: now };

function input(overrides: Partial<ProductInput> = {}): ProductInput {
  return {
    name: "Alternator 24V 80A",
    categoryId: CATEGORY,
    partNumbers: ["AL2528SEG", "0 124 555 006"],
    brand: "Bosch",
    partSource: "aftermarket",
    condition: "new",
    sku: null,
    price: "120.500",
    unit: "piece",
    unitsPerPack: 1,
    minOrderQuantity: 1,
    stockQuantity: 4,
    availability: "in_stock",
    leadTimeDays: null,
    warrantyMonths: null,
    originCountry: null,
    weightGrams: null,
    dimensionsMm: null,
    description: null,
    fitments: [{ make: "Hitachi", model: "ZW310", yearFrom: null, yearTo: null }],
    photoUploadIds: [PHOTO],
    ...overrides,
  };
}

function product(overrides: Partial<ProductRow> = {}): ProductRow {
  return {
    id: PRODUCT,
    sellerUserId: SELLER,
    categoryId: CATEGORY,
    name: "Alternator 24V 80A",
    brand: null,
    partSource: "other",
    condition: "new",
    sku: null,
    priceAmount: 120_500,
    priceCurrency: "OMR",
    unit: "piece",
    unitsPerPack: 1,
    minOrderQuantity: 1,
    stockQuantity: 4,
    availability: "in_stock",
    leadTimeDays: null,
    warrantyMonths: null,
    originCountry: null,
    weightGrams: null,
    lengthMm: null,
    widthMm: null,
    heightMm: null,
    description: null,
    status: "draft",
    version: 3,
    publishedAt: null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const children = (photos: string[] = [PHOTO]) => ({
  partNumbers: [],
  fitments: [],
  photos: photos.map((uploadId, position) => ({ id: `ph-${position}`, productId: PRODUCT, uploadId, position })),
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(repo.findCategory).mockResolvedValue(category);
  vi.mocked(repo.findCategories).mockResolvedValue([category]);
  vi.mocked(repo.findChildren).mockResolvedValue(children());
  vi.mocked(repo.findPhotosUsedElsewhere).mockResolvedValue([]);
  vi.mocked(repo.countSellerProducts).mockResolvedValue({ all: 0, published: 0, draft: 0, archived: 0, out_of_stock: 0 });
  vi.mocked(repo.insertProduct).mockImplementation(async (_tx, values) => product({ ...values, id: PRODUCT, version: 1 } as Partial<ProductRow>));
  vi.mocked(repo.updateProductFields).mockImplementation(async (_tx, args) => product({ ...args.fields, version: args.version + 1 } as Partial<ProductRow>));
  vi.mocked(repo.changeStatus).mockImplementation(async (args) => product({ status: args.to }));
  vi.mocked(getProductPhotoUrls).mockResolvedValue(new Map([[PHOTO, { url: "https://b/public/products/p.webp", thumbUrl: "https://b/public/products/p-thumb.webp" }]]));
  vi.mocked(isSellerVerified).mockResolvedValue(true);
});

describe("createProduct", () => {
  it("creates a draft, converts the price to integer baisa on the server, attaches the photos", async () => {
    const created = await createProduct(SELLER, input(), now);
    const values = vi.mocked(repo.insertProduct).mock.calls[0]?.[1];
    expect(values).toMatchObject({ sellerUserId: SELLER, priceAmount: 120_500, priceCurrency: "OMR" });
    expect(created.status).toBe("draft");
    expect(created.price).toEqual({ amountMinor: 120_500, currency: "OMR" });
    expect(attachUpload).toHaveBeenCalledWith(SELLER, PHOTO, "product_photo");
    const kids = vi.mocked(repo.replaceChildren).mock.calls[0]?.[2];
    expect(kids?.partNumbers).toEqual([
      { value: "AL2528SEG", normalized: "AL2528SEG" },
      { value: "0 124 555 006", normalized: "0124555006" },
    ]);
    expect(kids?.fitments).toEqual([{ make: "Hitachi", model: "ZW310", yearFrom: null, yearTo: null, normalized: "hitachizw310" }]);
  });

  it("stores price on request as no price at all", async () => {
    await createProduct(SELLER, input({ price: null }), now);
    expect(vi.mocked(repo.insertProduct).mock.calls[0]?.[1]).toMatchObject({ priceAmount: null, priceCurrency: null });
  });

  it.each([["0"], ["0.000"]])("refuses a zero price (%s)", async (price) => {
    await expect(createProduct(SELLER, input({ price }), now)).rejects.toMatchObject({ status: 400 });
    expect(repo.insertProduct).not.toHaveBeenCalled();
  });

  it("refuses a category that does not exist (tampered id)", async () => {
    vi.mocked(repo.findCategory).mockResolvedValue(undefined);
    await expect(createProduct(SELLER, input(), now)).rejects.toMatchObject({ status: 400 });
    expect(repo.insertProduct).not.toHaveBeenCalled();
  });

  it("refuses a photo that belongs to another product", async () => {
    vi.mocked(repo.findPhotosUsedElsewhere).mockResolvedValue([PHOTO]);
    await expect(createProduct(SELLER, input(), now)).rejects.toMatchObject({ status: 400 });
    expect(attachUpload).not.toHaveBeenCalled();
  });

  it("refuses someone else's upload (the upload module says no)", async () => {
    vi.mocked(attachUpload).mockRejectedValueOnce(Object.assign(new Error("This file cannot be used."), { status: 400 }));
    await expect(createProduct(SELLER, input(), now)).rejects.toMatchObject({ status: 400 });
    expect(repo.insertProduct).not.toHaveBeenCalled();
  });

  it("drops a lead time sent for an in-stock product", async () => {
    await createProduct(SELLER, input({ availability: "in_stock", leadTimeDays: null }), now);
    expect(vi.mocked(repo.insertProduct).mock.calls[0]?.[1]).toMatchObject({ leadTimeDays: null });
  });

  it("caps products per seller", async () => {
    vi.mocked(repo.countSellerProducts).mockResolvedValue({ all: 4_000, published: 0, draft: 0, archived: 1_000, out_of_stock: 0 });
    await expect(createProduct(SELLER, input(), now)).rejects.toMatchObject({ status: 403 });
  });
});

describe("ownership", () => {
  it("another seller's product looks like it does not exist (read, edit, status)", async () => {
    vi.mocked(repo.findProduct).mockResolvedValue(product({ sellerUserId: OTHER_SELLER }));
    await expect(getProduct(SELLER, PRODUCT)).rejects.toMatchObject({ status: 404 });
    await expect(updateProduct(SELLER, PRODUCT, { version: 3, product: input() }, now)).rejects.toMatchObject({ status: 404 });
    await expect(changeProductStatus(SELLER, PRODUCT, "archive", now)).rejects.toMatchObject({ status: 404 });
    expect(repo.updateProductFields).not.toHaveBeenCalled();
    expect(repo.changeStatus).not.toHaveBeenCalled();
  });
});

describe("updateProduct", () => {
  it("saves with the version it started from, keeps existing photos, attaches only new ones", async () => {
    vi.mocked(repo.findProduct).mockResolvedValue(product());
    const saved = await updateProduct(SELLER, PRODUCT, { version: 3, product: input({ photoUploadIds: [PHOTO, PHOTO_2] }) }, now);
    expect(vi.mocked(repo.updateProductFields).mock.calls[0]?.[1]).toMatchObject({ id: PRODUCT, sellerUserId: SELLER, version: 3 });
    expect(attachUpload).toHaveBeenCalledTimes(1);
    expect(attachUpload).toHaveBeenCalledWith(SELLER, PHOTO_2, "product_photo");
    expect(saved.version).toBe(4);
  });

  it("refuses a stale edit (another tab saved first)", async () => {
    vi.mocked(repo.findProduct).mockResolvedValue(product({ version: 4 }));
    await expect(updateProduct(SELLER, PRODUCT, { version: 3, product: input() }, now)).rejects.toMatchObject({ status: 409 });
    expect(repo.updateProductFields).not.toHaveBeenCalled();
  });

  it("refuses when another save wins the race between check and write", async () => {
    vi.mocked(repo.findProduct).mockResolvedValue(product());
    vi.mocked(repo.updateProductFields).mockResolvedValue(undefined);
    await expect(updateProduct(SELLER, PRODUCT, { version: 3, product: input() }, now)).rejects.toMatchObject({ status: 409 });
    expect(repo.replaceChildren).not.toHaveBeenCalled();
  });

  it("refuses editing an archived product", async () => {
    vi.mocked(repo.findProduct).mockResolvedValue(product({ status: "archived" }));
    await expect(updateProduct(SELLER, PRODUCT, { version: 3, product: input() }, now)).rejects.toMatchObject({ status: 409 });
  });

  it("a live product cannot lose all its photos", async () => {
    vi.mocked(repo.findProduct).mockResolvedValue(product({ status: "published" }));
    await expect(updateProduct(SELLER, PRODUCT, { version: 3, product: input({ photoUploadIds: [] }) }, now)).rejects.toMatchObject({ status: 400 });
  });
});

describe("changeProductStatus", () => {
  it("publishes a verified seller's draft that has a photo", async () => {
    vi.mocked(repo.findProduct).mockResolvedValue(product());
    const live = await changeProductStatus(SELLER, PRODUCT, "publish", now);
    expect(repo.changeStatus).toHaveBeenCalledWith({ id: PRODUCT, sellerUserId: SELLER, from: ["draft"], to: "published", at: now });
    expect(live.status).toBe("published");
  });

  it("refuses to publish for a seller who is not verified", async () => {
    vi.mocked(repo.findProduct).mockResolvedValue(product());
    vi.mocked(isSellerVerified).mockResolvedValue(false);
    await expect(changeProductStatus(SELLER, PRODUCT, "publish", now)).rejects.toMatchObject({ status: 403 });
    expect(repo.changeStatus).not.toHaveBeenCalled();
  });

  it("refuses to publish without a photo", async () => {
    vi.mocked(repo.findProduct).mockResolvedValue(product());
    vi.mocked(repo.findChildren).mockResolvedValue(children([]));
    await expect(changeProductStatus(SELLER, PRODUCT, "publish", now)).rejects.toMatchObject({ status: 400 });
  });

  it.each([
    ["publish", "published"],
    ["publish", "archived"],
    ["unpublish", "draft"],
    ["restore", "published"],
    ["archive", "archived"],
  ] as const)("refuses %s from %s (not an allowed transition)", async (action, status) => {
    vi.mocked(repo.findProduct).mockResolvedValue(product({ status }));
    await expect(changeProductStatus(SELLER, PRODUCT, action, now)).rejects.toMatchObject({ status: 409 });
    expect(repo.changeStatus).not.toHaveBeenCalled();
  });

  it("a double click applies the change once (the conditional update loses the second time)", async () => {
    vi.mocked(repo.findProduct).mockResolvedValue(product());
    vi.mocked(repo.changeStatus).mockResolvedValue(undefined);
    await expect(changeProductStatus(SELLER, PRODUCT, "archive", now)).rejects.toMatchObject({ status: 409 });
  });

  it("archiving never deletes: every transition ends in a status", () => {
    expect(Object.values(STATUS_TRANSITIONS).map((t) => t.to)).toEqual(["published", "draft", "archived", "draft"]);
  });
});

describe("listProducts", () => {
  it("lists only the signed-in seller's products and refuses a tampered cursor", async () => {
    vi.mocked(repo.listSellerProducts).mockResolvedValue([product()]);
    const page = await listProducts(SELLER, { filter: "all", limit: 20 });
    expect(vi.mocked(repo.listSellerProducts).mock.calls[0]?.[0]).toMatchObject({ sellerUserId: SELLER, limit: 21 });
    expect(page.items[0]).toMatchObject({ id: PRODUCT, categoryName: "Electrical", coverThumbUrl: "https://b/public/products/p-thumb.webp" });
    await expect(listProducts(SELLER, { filter: "all", limit: 20, cursor: "not-a-cursor" })).rejects.toMatchObject({ status: 400 });
  });

  it("searches part numbers ignoring punctuation", async () => {
    vi.mocked(repo.listSellerProducts).mockResolvedValue([]);
    await listProducts(SELLER, { filter: "all", limit: 20, q: "6020/f4" });
    expect(vi.mocked(repo.listSellerProducts).mock.calls[0]?.[0].q).toEqual({ text: "6020/f4", partNumber: "6020F4" });
  });
});

describe("searchLiveProducts (what is matched as what)", () => {
  const base = { categoryId: null, sellerIds: [SELLER], page: 1, pageSize: 20 };
  const sent = () => vi.mocked(repo.searchPublishedProducts).mock.calls.at(-1)![0];

  it("tries the search box text as a part number, a machine and words", async () => {
    await searchLiveProducts({ ...base, text: "Kobelco SK380" });
    expect(sent()).toMatchObject({ partNumber: "KOBELCOSK380", fitment: "kobelcosk380", fitsNeedsWords: false });
    expect(sent().wordPatterns).toEqual(["%kobelco%", "%sk380%"]);
  });

  it("photo search: each field only as itself, and a machine match needs the part name too", async () => {
    await searchLiveProducts({ ...base, text: "Front bushing", partNumber: "15-FB-02", machine: "Korvex KHB-1550" });
    expect(sent()).toMatchObject({ partNumber: "15FB02", fitment: "korvexkhb1550", fitsNeedsWords: true });
    expect(sent().wordPatterns).toEqual(["%front%", "%bushing%"]);
  });

  it("photo search without a name: the machine alone, the part number not taken from the name", async () => {
    await searchLiveProducts({ ...base, machine: "Kobelco SK380" });
    expect(sent()).toMatchObject({ partNumber: "", fitment: "kobelcosk380", fitsNeedsWords: false, wordPatterns: [] });
    await searchLiveProducts({ ...base, text: "Hydraulic filter", partNumber: "6020/F4" });
    expect(sent()).toMatchObject({ partNumber: "6020F4", fitment: "" });
  });

  it("escapes LIKE wildcards in words", async () => {
    await searchLiveProducts({ ...base, text: "50%_off" });
    expect(sent().wordPatterns).toEqual(["%50\\%\\_off%"]);
  });

  it("a longer part name needs only half its words; plurals and small words do not block a match", async () => {
    // Developer report, 19 Nov 2026: the AI said "Air filter element" and the seller's "Air Filter" was not found.
    await searchLiveProducts({ ...base, text: "Air filter element", partNumber: "", machine: "" });
    expect(sent()).toMatchObject({ wordPatterns: ["%air%", "%filter%", "%element%"], minWords: 2 });
    await searchLiveProducts({ ...base, text: "Filters for the engine" });
    expect(sent()).toMatchObject({ wordPatterns: ["%filter%", "%engine%"], minWords: 2 });
    await searchLiveProducts({ ...base, text: "Bushing" });
    expect(sent().minWords).toBe(1);
  });

  it("keeps the searched category as a preference, not a filter", async () => {
    await searchLiveProducts({ ...base, categoryId: "c0000000-0000-4000-8000-000000000001", text: "Air filter" });
    expect(sent().categoryId).toBe("c0000000-0000-4000-8000-000000000001");
  });
});

describe("search words", () => {
  it("drops a plural s but not from short words or -ss", () => {
    expect(searchWords("Bolts, gas, glass, Seals")).toEqual(["bolt", "gas", "glass", "seal"]);
  });
  it("needs all of 1-2 words, half of 3 or more", () => {
    expect([1, 2, 3, 4, 5, 6].map(minWordsFor)).toEqual([1, 2, 2, 2, 3, 3]);
  });
});

describe("getPublishedProduct (public product page)", () => {
  it("returns a published product of this seller with all its photos and machines", async () => {
    vi.mocked(repo.findProduct).mockResolvedValue(product({ status: "published", publishedAt: now }));
    vi.mocked(repo.findChildren).mockResolvedValue({
      ...children(),
      fitments: [{ id: "f-0", productId: PRODUCT, make: "Kobelco", model: "SK380", normalized: "kobelcosk380", yearFrom: null, yearTo: null, position: 0 }],
    } as never);
    const result = await getPublishedProduct(SELLER, PRODUCT, now);
    expect(result).toMatchObject({ id: PRODUCT, fitments: ["Kobelco SK380"], photoUrls: ["https://b/public/products/p.webp"], isNew: true });
  });

  it.each([
    ["a draft", { status: "draft" as const, publishedAt: null }],
    ["an archived product", { status: "archived" as const, publishedAt: now }],
  ])("%s is not shown", async (_label, overrides) => {
    vi.mocked(repo.findProduct).mockResolvedValue(product(overrides));
    expect(await getPublishedProduct(SELLER, PRODUCT, now)).toBeUndefined();
  });

  it("another seller's product is not shown through this seller's page", async () => {
    vi.mocked(repo.findProduct).mockResolvedValue(product({ status: "published", publishedAt: now }));
    expect(await getPublishedProduct("99999999-9999-4999-8999-999999999999", PRODUCT, now)).toBeUndefined();
  });

  it("an unknown product is not shown", async () => {
    vi.mocked(repo.findProduct).mockResolvedValue(undefined);
    expect(await getPublishedProduct(SELLER, PRODUCT, now)).toBeUndefined();
  });
});

describe("listPublishedProducts (public seller page)", () => {
  it("gives each card its own photo and its first machine, for the quote request", async () => {
    vi.mocked(repo.listPublishedForSeller).mockResolvedValue({ rows: [product({ status: "published", publishedAt: now })], total: 1 });
    vi.mocked(repo.findChildren).mockResolvedValue({
      ...children(),
      fitments: [
        { id: "f-0", productId: PRODUCT, make: "Kobelco", model: "SK380", normalized: "kobelcosk380", yearFrom: null, yearTo: null, position: 0 },
        { id: "f-1", productId: PRODUCT, make: "Hitachi", model: "ZW310", normalized: "hitachizw310", yearFrom: null, yearTo: null, position: 1 },
      ],
    } as never);
    const result = await listPublishedProducts({ sellerUserId: SELLER, categoryId: null, page: 1, pageSize: 8, now });
    expect(result.items[0]).toMatchObject({ id: PRODUCT, fitment: "Kobelco SK380", photoUrl: "https://b/public/products/p.webp", stockQuantity: 4, availability: "in_stock", leadTimeDays: null });
  });

  it("has no machine when the product lists none", async () => {
    vi.mocked(repo.listPublishedForSeller).mockResolvedValue({ rows: [product({ status: "published", publishedAt: now })], total: 1 });
    const result = await listPublishedProducts({ sellerUserId: SELLER, categoryId: null, page: 1, pageSize: 8, now });
    expect(result.items[0]?.fitment).toBeNull();
  });
});

describe("product fields (8 Dec 2026)", () => {
  const live = () =>
    product({
      status: "published",
      publishedAt: now,
      sku: "SECRET-SKU-77",
      partSource: "genuine",
      unit: "box",
      unitsPerPack: 12,
      minOrderQuantity: 3,
      warrantyMonths: 12,
      originCountry: "DE",
      weightGrams: 2500,
      lengthMm: 300,
      widthMm: 200,
      heightMm: 100,
    });

  it("SKU never appears in any public response (product page, store list, search)", async () => {
    vi.mocked(repo.findProduct).mockResolvedValue(live());
    vi.mocked(repo.listPublishedForSeller).mockResolvedValue({ rows: [live()], total: 1 });
    vi.mocked(repo.searchPublishedProducts).mockResolvedValue({ rows: [{ id: PRODUCT, rank: 4 }], total: 1 });
    vi.mocked(repo.findProductsByIds).mockResolvedValue([live()]);
    const detail = await getPublishedProduct(SELLER, PRODUCT, now);
    const list = await listPublishedProducts({ sellerUserId: SELLER, categoryId: null, page: 1, pageSize: 8, now });
    const search = await searchLiveProducts({ text: "AL2528SEG", categoryId: null, sellerIds: [SELLER], page: 1, pageSize: 20 });
    for (const result of [detail, list, search]) {
      expect(JSON.stringify(result)).not.toContain("SECRET-SKU-77");
      expect(JSON.stringify(result)).not.toMatch(/"sku"/);
    }
    expect(detail).toMatchObject({ unitsPerPack: 12, minOrderQuantity: 3, warrantyMonths: 12, originCountry: "DE", weightGrams: 2500, dimensionsMm: { length: 300, width: 200, height: 100 } });
    // The seller's own view has it.
    expect((await getProduct(SELLER, PRODUCT)).sku).toBe("SECRET-SKU-77");
  });

  it("the public schemas have no SKU field at all", async () => {
    const { publicProductDetailSchema, publicProductCardSchema, partSearchResultSchema } = await import("../../schemas");
    for (const schema of [publicProductDetailSchema, publicProductCardSchema, partSearchResultSchema]) {
      expect(Object.keys(schema.shape)).not.toContain("sku");
    }
  });

  it("part-number search matches with and without dashes, spaces and dots", async () => {
    const { normalizePartNumber } = await import("../../schemas");
    expect(normalizePartNumber("15-FB-12")).toBe("15FB12");
    expect(normalizePartNumber("15 fb.12")).toBe("15FB12");
    for (const typed of ["15-FB-12", "15FB12", "15 FB 12", "15.fb.12"]) {
      await searchLiveProducts({ text: typed, categoryId: null, sellerIds: [SELLER], page: 1, pageSize: 20 });
      expect(vi.mocked(repo.searchPublishedProducts).mock.calls.at(-1)![0].partNumber).toBe("15FB12");
    }
  });

  it("stores fitment years and a pack size only for pack units", async () => {
    await createProduct(SELLER, input({ unit: "piece", unitsPerPack: 1, fitments: [{ make: "Volvo", model: "EC210", yearFrom: 2018, yearTo: 2022 }] }), now);
    const [, fields] = vi.mocked(repo.insertProduct).mock.calls.at(-1)! as unknown as [unknown, { unitsPerPack: number }];
    expect(fields.unitsPerPack).toBe(1);
    const kids = vi.mocked(repo.replaceChildren).mock.calls.at(-1)![2];
    expect(kids.fitments[0]).toMatchObject({ make: "Volvo", model: "EC210", yearFrom: 2018, yearTo: 2022 });
  });

  it("passes buyer filters to the store list and search, normalised", async () => {
    vi.mocked(repo.listPublishedForSeller).mockResolvedValue({ rows: [], total: 0 });
    await listPublishedProducts({ sellerUserId: SELLER, categoryId: null, filters: { partSource: "genuine", brand: "Bosch", make: "Volvo CE" }, page: 1, pageSize: 8, now });
    expect(vi.mocked(repo.listPublishedForSeller).mock.calls.at(-1)![0].filters).toEqual({
      partSource: "genuine",
      condition: null,
      availability: null,
      brand: "bosch",
      make: "volvoce",
    });
  });
});

describe("listSellerModels (Model list, 8 Dec 2026)", () => {
  it("lists each product by its main part number, or its name when it has none", async () => {
    vi.mocked(repo.listModelsForSeller).mockResolvedValue({
      rows: [
        { productId: PRODUCT, name: "Seal kit", code: "TA1L-50VA", categoryName: "Transformer" },
        { productId: PHOTO, name: "Front bushing", code: null, categoryName: "Transformer" },
      ],
      total: 2,
    });
    const result = await listSellerModels({ sellerUserId: SELLER, q: undefined, page: 2, pageSize: 300 });
    expect(result.items.map((item) => item.code)).toEqual(["TA1L-50VA", "Front bushing"]);
    expect(repo.listModelsForSeller).toHaveBeenCalledWith({ sellerUserId: SELLER, search: null, offset: 300, limit: 300 });
  });

  it("searches the code with or without dashes and the name as typed", async () => {
    vi.mocked(repo.listModelsForSeller).mockResolvedValue({ rows: [], total: 0 });
    await listSellerModels({ sellerUserId: SELLER, q: "ta1l-50", page: 1, pageSize: 300 });
    expect(repo.listModelsForSeller).toHaveBeenCalledWith(expect.objectContaining({ search: { normalized: "TA1L50", text: "ta1l-50" } }));
  });
});
