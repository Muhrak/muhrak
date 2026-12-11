import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductData } from "../../schemas";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
  });
});

const TX = { tx: true };
vi.mock("./manufacturers.repository", () => ({
  inTransaction: vi.fn(async (work: (tx: unknown) => unknown) => work(TX)),
  lockImportKey: vi.fn(),
  findImport: vi.fn(),
  insertImport: vi.fn(),
  findManufacturerKeys: vi.fn(async () => new Map()),
  findProductKeys: vi.fn(async () => []),
}));
vi.mock("../audit", () => ({ recordAudit: vi.fn() }));
vi.mock("../auth", () => ({
  createManagedManufacturerAccount: vi.fn(),
  getManagedAccount: vi.fn(),
  getManagedSellerIds: vi.fn(async () => new Set()),
  renameManagedManufacturer: vi.fn(),
  setManagedManufacturerHidden: vi.fn(),
}));
vi.mock("../catalog", () => ({
  changeProductStatus: vi.fn(),
  createProduct: vi.fn(),
  getProduct: vi.fn(),
  getSellerCatalogStats: vi.fn(async () => new Map()),
  listProducts: vi.fn(),
}));
vi.mock("../seller", () => ({
  createManagedProfile: vi.fn(),
  getManagedProfile: vi.fn(),
  listManagedProfiles: vi.fn(),
  setManagedLogo: vi.fn(),
  updateManagedProfile: vi.fn(),
}));
vi.mock("../upload", () => ({ getPublicLogoUrls: vi.fn(async () => new Map()), importManagedImage: vi.fn() }));

const repo = await import("./manufacturers.repository");
const { recordAudit } = await import("../audit");
const auth = await import("../auth");
const catalog = await import("../catalog");
const seller = await import("../seller");
const upload = await import("../upload");
const service = await import("./manufacturers.service");
const { notFound } = await import("../../shared/errors");

const ADMIN = { userId: "99999999-9999-4999-8999-999999999999", ip: "10.0.0.1" };
const M = "11111111-1111-4111-8111-111111111111";
const OTHER_M = "33333333-3333-4333-8333-333333333333";
const PRODUCT = "22222222-2222-4222-8222-222222222222";
const PHOTO = "44444444-4444-4444-8444-444444444444";
const now = new Date("2026-12-11T10:00:00Z");

const data = { companyName: "HPS International", about: "Hydraulic cylinders.", website: "https://hps.example", phone: null, country: null, city: null, brands: [] };
const profile = { userId: M, ...data, phone: "", country: "", city: "", logoUploadId: null, createdAt: now };
const product = { name: "Hydraulic cylinder V72", photoUploadIds: [PHOTO] } as unknown as ProductData;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(repo.findImport).mockResolvedValue(undefined);
  vi.mocked(auth.getManagedAccount).mockResolvedValue({ id: M, hidden: false, createdAt: now });
  vi.mocked(seller.getManagedProfile).mockResolvedValue(profile as never);
  vi.mocked(auth.createManagedManufacturerAccount).mockResolvedValue(M);
  vi.mocked(catalog.createProduct).mockResolvedValue({ id: PRODUCT, status: "draft" } as never);
  vi.mocked(catalog.changeProductStatus).mockResolvedValue({ id: PRODUCT, status: "published" } as never);
});

describe("only Muhrak-managed manufacturers can be touched", () => {
  it("a real seller's (or any other) id is a 404 for every action: nothing created, changed or uploaded", async () => {
    vi.mocked(auth.getManagedAccount).mockRejectedValue(notFound("Manufacturer not found"));
    await expect(service.addProduct(ADMIN, M, { product, publish: true })).rejects.toMatchObject({ status: 404 });
    await expect(service.addImage(ADMIN, M, "product_photo", new Uint8Array([1]))).rejects.toMatchObject({ status: 404 });
    await expect(service.updateManufacturer(ADMIN, M, data)).rejects.toMatchObject({ status: 404 });
    await expect(service.setHidden(ADMIN, M, true)).rejects.toMatchObject({ status: 404 });
    await expect(service.changeStatus(ADMIN, M, PRODUCT, "archive")).rejects.toMatchObject({ status: 404 });
    expect(catalog.createProduct).not.toHaveBeenCalled();
    expect(upload.importManagedImage).not.toHaveBeenCalled();
    expect(seller.updateManagedProfile).not.toHaveBeenCalled();
    expect(auth.setManagedManufacturerHidden).not.toHaveBeenCalled();
    expect(catalog.changeProductStatus).not.toHaveBeenCalled();
  });
});

describe("createManufacturer", () => {
  it("creates the account, the verified profile, the import record and the audit row in one transaction", async () => {
    const result = await service.createManufacturer(ADMIN, { ...data, importKey: "muhrak.com:brand:48" }, now);
    expect(result.existed).toBe(false);
    expect(repo.lockImportKey).toHaveBeenCalledWith(TX, "muhrak.com:brand:48");
    expect(auth.createManagedManufacturerAccount).toHaveBeenCalledWith(TX, "HPS International", now);
    expect(seller.createManagedProfile).toHaveBeenCalledWith(TX, M, expect.objectContaining({ companyName: "HPS International" }), ADMIN.userId, now);
    expect(repo.insertImport).toHaveBeenCalledWith(TX, expect.objectContaining({ importKey: "muhrak.com:brand:48", kind: "manufacturer", targetId: M }));
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "manufacturer.created", entityId: M, actorUserId: ADMIN.userId }), TX);
  });

  it("running the import again returns the existing manufacturer and creates nothing", async () => {
    vi.mocked(repo.findImport).mockResolvedValue({ importKey: "muhrak.com:brand:48", kind: "manufacturer", targetId: M, manufacturerUserId: M, createdBy: ADMIN.userId, createdAt: now });
    const result = await service.createManufacturer(ADMIN, { ...data, importKey: "muhrak.com:brand:48" }, now);
    expect(result.existed).toBe(true);
    expect(result.manufacturer.id).toBe(M);
    expect(auth.createManagedManufacturerAccount).not.toHaveBeenCalled();
    expect(recordAudit).not.toHaveBeenCalled();
  });

  it("refuses a product's import key used as a manufacturer's", async () => {
    vi.mocked(repo.findImport).mockResolvedValue({ importKey: "k:1", kind: "product", targetId: PRODUCT, manufacturerUserId: M, createdBy: ADMIN.userId, createdAt: now });
    await expect(service.createManufacturer(ADMIN, { ...data, importKey: "k:1" }, now)).rejects.toMatchObject({ status: 400 });
    expect(auth.createManagedManufacturerAccount).not.toHaveBeenCalled();
  });

  it("missing details are saved empty and shown back as not available (null)", async () => {
    const result = await service.getManufacturer(M);
    expect(result.manufacturer).toMatchObject({ phone: null, country: null, city: null });
  });
});

describe("addProduct", () => {
  it("creates through the catalog (its rules) as the manufacturer, publishes it with a photo, records the key and audits", async () => {
    const result = await service.addProduct(ADMIN, M, { importKey: "muhrak.com:product:812", product, publish: true }, now);
    expect(result).toEqual({ productId: PRODUCT, status: "published", existed: false });
    expect(catalog.createProduct).toHaveBeenCalledWith(M, product, now);
    expect(catalog.changeProductStatus).toHaveBeenCalledWith(M, PRODUCT, "publish", now);
    expect(repo.insertImport).toHaveBeenCalledWith(TX, expect.objectContaining({ importKey: "muhrak.com:product:812", kind: "product", manufacturerUserId: M }));
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "manufacturer.product_created", entityId: PRODUCT }), TX);
  });

  it("a product without photos stays a draft (a live product needs one)", async () => {
    const result = await service.addProduct(ADMIN, M, { product: { ...product, photoUploadIds: [] }, publish: true }, now);
    expect(result.status).toBe("draft");
    expect(catalog.changeProductStatus).not.toHaveBeenCalled();
  });

  it("running the import again returns the existing product: no second product", async () => {
    vi.mocked(repo.findImport).mockResolvedValue({ importKey: "p:1", kind: "product", targetId: PRODUCT, manufacturerUserId: M, createdBy: ADMIN.userId, createdAt: now });
    vi.mocked(catalog.getProduct).mockResolvedValue({ id: PRODUCT, status: "published" } as never);
    const result = await service.addProduct(ADMIN, M, { importKey: "p:1", product, publish: true }, now);
    expect(result).toEqual({ productId: PRODUCT, status: "published", existed: true });
    expect(catalog.createProduct).not.toHaveBeenCalled();
  });

  it("refuses another manufacturer's product key (tampered import file)", async () => {
    vi.mocked(repo.findImport).mockResolvedValue({ importKey: "p:1", kind: "product", targetId: PRODUCT, manufacturerUserId: OTHER_M, createdBy: ADMIN.userId, createdAt: now });
    await expect(service.addProduct(ADMIN, M, { importKey: "p:1", product, publish: true }, now)).rejects.toMatchObject({ status: 400 });
    expect(catalog.createProduct).not.toHaveBeenCalled();
  });
});

describe("addImage", () => {
  it("a logo is checked by the upload module as the manufacturer's, set at once and audited", async () => {
    vi.mocked(upload.importManagedImage).mockResolvedValue({ id: PHOTO } as never);
    await service.addImage(ADMIN, M, "seller_logo", new Uint8Array([1, 2]));
    expect(upload.importManagedImage).toHaveBeenCalledWith(M, "seller_logo", expect.any(Uint8Array));
    expect(seller.setManagedLogo).toHaveBeenCalledWith(M, PHOTO);
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "manufacturer.logo_set" }));
  });

  it("a product photo waits to be named in a product", async () => {
    vi.mocked(upload.importManagedImage).mockResolvedValue({ id: PHOTO } as never);
    expect(await service.addImage(ADMIN, M, "product_photo", new Uint8Array([1]))).toEqual({ uploadId: PHOTO });
    expect(seller.setManagedLogo).not.toHaveBeenCalled();
  });
});
