import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StoreDocumentRow } from "../../db/schema";
import { storeDocumentInputSchema, storeDocumentUpdateSchema } from "../../schemas";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
  });
});

vi.mock("./document.repository", () => ({
  transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => work({ tx: true })),
  lockSeller: vi.fn(),
  countBySeller: vi.fn(),
  insertDocument: vi.fn(),
  findOwned: vi.fn(),
  updateOwned: vi.fn(),
  deleteOwned: vi.fn(),
  listBySeller: vi.fn(),
  listTypesBySeller: vi.fn(),
  listBySellerAndProduct: vi.fn(),
  findLinks: vi.fn(),
  replaceLinks: vi.fn(),
  addLink: vi.fn(),
  removeLink: vi.fn(),
  countLinks: vi.fn(),
  touch: vi.fn(),
}));
vi.mock("../catalog", () => ({ getOwnedProductNames: vi.fn(), isPublishedProductOf: vi.fn() }));
vi.mock("../seller", () => ({ isSellerVerified: vi.fn() }));
vi.mock("../upload", () => ({ attachUploadsInTx: vi.fn(), getUploads: vi.fn(), getStoreDocumentLink: vi.fn() }));

const repo = await import("./document.repository");
const catalog = await import("../catalog");
const seller = await import("../seller");
const upload = await import("../upload");
const documents = await import("./document.service");

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const DOC = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const UPLOAD = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const VERIFICATION_UPLOAD = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const B_PRODUCT = "33333333-3333-4333-8333-333333333333";
const now = new Date("2026-12-08T10:00:00Z");

function doc(overrides: Partial<StoreDocumentRow> = {}): StoreDocumentRow {
  return {
    id: DOC,
    sellerUserId: A,
    uploadId: UPLOAD,
    title: "Breaker catalogue 2026",
    type: "catalogue",
    language: "en",
    fileSizeBytes: 2_000_000,
    originalFilename: "catalogue.pdf",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const input = (overrides: Record<string, unknown> = {}) =>
  storeDocumentInputSchema.parse({ uploadId: UPLOAD, title: "Breaker catalogue 2026", type: "catalogue", language: "en", fileName: "catalogue.pdf", ...overrides });

beforeEach(() => {
  vi.clearAllMocks();
  // Seller A owns P1 and P2; B_PRODUCT is seller B's.
  vi.mocked(catalog.getOwnedProductNames).mockImplementation(async (sellerId, ids) => {
    const own: Record<string, [string, string][]> = { [A]: [[P1, "Chisel"], [P2, "Piston"]], [B]: [[B_PRODUCT, "B's part"]] };
    return new Map((own[sellerId] ?? []).filter(([id]) => ids.includes(id)));
  });
  vi.mocked(repo.countBySeller).mockResolvedValue(0);
  vi.mocked(repo.insertDocument).mockResolvedValue(doc());
  vi.mocked(repo.findLinks).mockResolvedValue([]);
  vi.mocked(upload.getUploads).mockResolvedValue([{ id: UPLOAD, purpose: "store_document", contentType: "application/pdf", sizeBytes: 2_000_000, status: "ready" }]);
  vi.mocked(seller.isSellerVerified).mockResolvedValue(true);
});

describe("input validation", () => {
  it("needs a title of at most 120 characters, a known type and language", () => {
    expect(storeDocumentInputSchema.safeParse({ uploadId: UPLOAD, title: "  ", type: "catalogue", language: "en" }).success).toBe(false);
    expect(storeDocumentInputSchema.safeParse({ uploadId: UPLOAD, type: "catalogue", language: "en" }).success).toBe(false);
    expect(storeDocumentInputSchema.safeParse({ uploadId: UPLOAD, title: "x".repeat(121), type: "catalogue", language: "en" }).success).toBe(false);
    expect(storeDocumentInputSchema.safeParse({ uploadId: UPLOAD, title: "Manual", type: "commercial_registration", language: "en" }).success).toBe(false);
    expect(storeDocumentInputSchema.safeParse({ uploadId: UPLOAD, title: "Manual", type: "manual", language: "fr" }).success).toBe(false);
    expect(storeDocumentInputSchema.safeParse({ uploadId: UPLOAD, title: "Bad\u0000title", type: "manual", language: "en" }).success).toBe(false);
  });

  it("cleans the file name: no folders, quotes or control characters, always .pdf", () => {
    expect(input({ fileName: "C:\\Users\\me\\Price \"list\".pdf" }).fileName).toBe("Price list.pdf");
    expect(input({ fileName: "../../etc/passwd" }).fileName).toBe("passwd.pdf");
    expect(input({ fileName: ".pdf" }).fileName).toBe("document.pdf");
    expect(input({ fileName: undefined }).fileName).toBe("document.pdf");
  });

  it("drops repeated product ids and refuses an empty update", () => {
    expect(input({ productIds: [P1, P1, P2] }).productIds).toEqual([P1, P2]);
    expect(storeDocumentUpdateSchema.safeParse({}).success).toBe(false);
  });
});

describe("create", () => {
  it("attaches only the seller's own store_document upload and links their products", async () => {
    const result = await documents.create(A, input({ productIds: [P1] }), now);
    expect(upload.attachUploadsInTx).toHaveBeenCalledWith({ tx: true }, A, [UPLOAD], "store_document", now);
    expect(repo.lockSeller).toHaveBeenCalledWith({ tx: true }, A);
    expect(repo.insertDocument).toHaveBeenCalledWith({ tx: true }, expect.objectContaining({ sellerUserId: A, fileSizeBytes: 2_000_000 }));
    expect(repo.replaceLinks).toHaveBeenCalledWith({ tx: true }, DOC, [P1]);
    expect(result.id).toBe(DOC);
  });

  it("refuses a verification upload (the upload module will not attach another purpose)", async () => {
    vi.mocked(upload.attachUploadsInTx).mockRejectedValueOnce(Object.assign(new Error("This file cannot be used."), { status: 400 }));
    await expect(documents.create(A, input({ uploadId: VERIFICATION_UPLOAD }), now)).rejects.toThrow("cannot be used");
    expect(repo.insertDocument).not.toHaveBeenCalled();
  });

  it("refuses an upload that is not a store PDF even if attaching passed", async () => {
    vi.mocked(upload.getUploads).mockResolvedValueOnce([{ id: UPLOAD, purpose: "seller_document", contentType: "application/pdf", sizeBytes: 10, status: "ready" }]);
    await expect(documents.create(A, input(), now)).rejects.toMatchObject({ status: 400 });
    expect(repo.insertDocument).not.toHaveBeenCalled();
  });

  it("refuses the 51st document", async () => {
    vi.mocked(repo.countBySeller).mockResolvedValueOnce(50);
    await expect(documents.create(A, input(), now)).rejects.toMatchObject({ status: 400 });
    expect(upload.attachUploadsInTx).not.toHaveBeenCalled();
  });

  it("refuses to link another seller's product", async () => {
    await expect(documents.create(A, input({ productIds: [P1, B_PRODUCT] }), now)).rejects.toMatchObject({ status: 400 });
    expect(repo.transaction).not.toHaveBeenCalled();
  });
});

describe("ownership", () => {
  it("seller B cannot edit, delete, link, unlink or open seller A's document", async () => {
    // The repository only finds a document for its owner.
    vi.mocked(repo.findOwned).mockResolvedValue(undefined);
    vi.mocked(repo.updateOwned).mockResolvedValue(undefined);
    vi.mocked(repo.deleteOwned).mockResolvedValue(undefined);
    await expect(documents.update(B, DOC, { title: "Mine now" }, now)).rejects.toMatchObject({ status: 404 });
    await expect(documents.remove(B, DOC)).rejects.toMatchObject({ status: 404 });
    await expect(documents.link(B, DOC, B_PRODUCT, now)).rejects.toMatchObject({ status: 404 });
    await expect(documents.unlink(B, DOC, P1, now)).rejects.toMatchObject({ status: 404 });
    await expect(documents.getOwnFileLink(B, DOC)).rejects.toMatchObject({ status: 404 });
    expect(repo.updateOwned).toHaveBeenCalledWith({ tx: true }, B, DOC, expect.anything(), now);
    expect(repo.deleteOwned).toHaveBeenCalledWith(B, DOC);
    expect(repo.findOwned).toHaveBeenCalledWith(B, DOC, { tx: true });
    expect(repo.addLink).not.toHaveBeenCalled();
    expect(repo.removeLink).not.toHaveBeenCalled();
    expect(upload.getStoreDocumentLink).not.toHaveBeenCalled();
  });

  it("seller A cannot link seller B's product to their own document", async () => {
    vi.mocked(repo.findOwned).mockResolvedValue(doc());
    await expect(documents.link(A, DOC, B_PRODUCT, now)).rejects.toMatchObject({ status: 400 });
    await expect(documents.update(A, DOC, { productIds: [B_PRODUCT] }, now)).rejects.toMatchObject({ status: 400 });
    expect(repo.addLink).not.toHaveBeenCalled();
    expect(repo.replaceLinks).not.toHaveBeenCalled();
  });

  it("links and unlinks the seller's own product; unlinking keeps the document", async () => {
    vi.mocked(repo.findOwned).mockResolvedValue(doc());
    vi.mocked(repo.countLinks).mockResolvedValue(0);
    vi.mocked(repo.removeLink).mockResolvedValue(true);
    await documents.link(A, DOC, P1, now);
    expect(repo.addLink).toHaveBeenCalledWith({ tx: true }, DOC, P1);
    await documents.unlink(A, DOC, P1, now);
    expect(repo.removeLink).toHaveBeenCalledWith({ tx: true }, DOC, P1);
    expect(repo.deleteOwned).not.toHaveBeenCalled();
  });

  it("lists linked products by name, never another seller's", async () => {
    vi.mocked(repo.listBySeller).mockResolvedValue([doc()]);
    vi.mocked(repo.findLinks).mockResolvedValue([
      { documentId: DOC, productId: P2 },
      { documentId: DOC, productId: P1 },
      { documentId: DOC, productId: B_PRODUCT },
    ]);
    const { items } = await documents.listOwn(A);
    expect(items[0]!.products).toEqual([
      { id: P1, name: "Chisel" },
      { id: P2, name: "Piston" },
    ]);
  });
});

describe("public endpoints never expose verification files", () => {
  it("the store list is built from store_documents rows only, without upload ids", async () => {
    vi.mocked(repo.listBySeller).mockResolvedValue([doc()]);
    vi.mocked(repo.listTypesBySeller).mockResolvedValue(["catalogue"]);
    const result = await documents.listForStore(A, {});
    expect(result.items).toHaveLength(1);
    const text = JSON.stringify(result);
    expect(text).not.toContain(UPLOAD);
    expect(text).not.toContain("files/");
    expect(Object.keys(result.items[0]!).sort()).toEqual(["createdAt", "fileName", "id", "language", "sizeBytes", "title", "type", "updatedAt"]);
  });

  it("a verification document's id is not a store document: 404, and no link is made", async () => {
    vi.mocked(repo.findOwned).mockResolvedValue(undefined);
    await expect(documents.getPublicFileLink(A, VERIFICATION_UPLOAD)).rejects.toMatchObject({ status: 404 });
    expect(upload.getStoreDocumentLink).not.toHaveBeenCalled();
  });

  it("links are made only through getStoreDocumentLink (which refuses other purposes)", async () => {
    vi.mocked(repo.findOwned).mockResolvedValue(doc());
    vi.mocked(upload.getStoreDocumentLink).mockResolvedValue({ url: "https://bucket.example/x", expiresAt: now.toISOString() });
    await documents.getPublicFileLink(A, DOC);
    expect(upload.getStoreDocumentLink).toHaveBeenCalledWith(UPLOAD, "catalogue.pdf", documents.STORE_DOCUMENT_LINK_SECONDS);
    expect(repo.findOwned).toHaveBeenCalledWith(A, DOC);
  });

  it("nothing for a store that is not live", async () => {
    vi.mocked(seller.isSellerVerified).mockResolvedValue(false);
    await expect(documents.listForStore(A, {})).rejects.toMatchObject({ status: 404 });
    await expect(documents.listForProduct(A, P1)).rejects.toMatchObject({ status: 404 });
    await expect(documents.getPublicFileLink(A, DOC)).rejects.toMatchObject({ status: 404 });
    expect(repo.listBySeller).not.toHaveBeenCalled();
    expect(repo.findOwned).not.toHaveBeenCalled();
  });

  it("nothing on a product page for a draft or another store's product", async () => {
    vi.mocked(catalog.isPublishedProductOf).mockResolvedValue(false);
    await expect(documents.listForProduct(A, B_PRODUCT)).rejects.toMatchObject({ status: 404 });
    expect(repo.listBySellerAndProduct).not.toHaveBeenCalled();
  });

  it("a product's documents come from that store only, each once", async () => {
    vi.mocked(catalog.isPublishedProductOf).mockResolvedValue(true);
    vi.mocked(repo.listBySellerAndProduct).mockResolvedValue([doc(), doc({ id: P2, type: "manual" })]);
    const result = await documents.listForProduct(A, P1);
    expect(repo.listBySellerAndProduct).toHaveBeenCalledWith(A, P1);
    expect(result.items.map((item) => item.id)).toEqual([DOC, P2]);
    expect(result.types).toEqual(["catalogue", "manual"]);
  });
});
