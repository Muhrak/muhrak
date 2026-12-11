import {
  ADMIN_MANUFACTURER_PAGE_SIZE,
  managedManufacturerInputSchema,
  type AdminManufacturerDetail,
  type AdminManufacturerList,
  type AdminManufacturerListQuery,
  type AdminManufacturerResponse,
  type ManagedManufacturerData,
  type ManagedProductCreateResponse,
  type ProductData,
  type ProductListQuery,
  type ProductListResponse,
  type ProductStatusAction,
} from "../../schemas";
import { badRequest, notFound } from "../../shared/errors";
import { logger } from "../../shared/logger";
import { recordAudit } from "../audit";
import { createManagedManufacturerAccount, getManagedAccount, getManagedSellerIds, renameManagedManufacturer, setManagedManufacturerHidden } from "../auth";
import { changeProductStatus, createProduct, getProduct, getSellerCatalogStats, listProducts } from "../catalog";
import { createManagedProfile, getManagedProfile, listManagedProfiles, setManagedLogo, updateManagedProfile, type ManagedProfile } from "../seller";
import { getPublicLogoUrls, importManagedImage } from "../upload";
import * as repo from "./manufacturers.repository";

/**
 * Manufacturers module (developer request, 11 Dec 2026): the admin console
 * section where Muhrak adds and manages manufacturers that have no account
 * of their own (first the old muhrak.com data). No tables of its own beyond
 * the import record: the account, profile, images and products are written
 * through the auth, seller, upload and catalog modules, under the same rules
 * as a seller's own (photo checks, product validation, status transitions).
 *
 * Rules:
 * - admin only (the routes), every change in the audit log;
 * - only Muhrak-managed manufacturers can be touched here (never a real
 *   seller's account: each call checks `getManagedAccount` first);
 * - an import key makes an import safe to run again: a manufacturer or
 *   product whose key is already recorded is returned, not created twice
 *   (an advisory lock per key stops two tabs racing).
 */

export interface AdminActor {
  userId: string;
  ip: string | null;
}

function toData(profile: ManagedProfile): ManagedManufacturerData {
  return {
    companyName: profile.companyName,
    about: profile.about,
    website: profile.website,
    phone: profile.phone || null,
    country: (profile.country || null) as ManagedManufacturerData["country"],
    city: profile.city || null,
    brands: profile.brands,
  };
}

async function requireManaged(id: string) {
  const account = await getManagedAccount(id);
  const profile = await getManagedProfile(id);
  if (!profile) throw notFound("Manufacturer not found");
  return { account, profile };
}

async function detail(id: string): Promise<AdminManufacturerDetail> {
  const { account, profile } = await requireManaged(id);
  const [logos, stats, keys] = await Promise.all([
    getPublicLogoUrls(profile.logoUploadId ? [profile.logoUploadId] : []),
    getSellerCatalogStats([id]),
    repo.findManufacturerKeys([id]),
  ]);
  const data = toData(profile);
  return {
    id,
    ...data,
    logoUrl: profile.logoUploadId ? (logos.get(profile.logoUploadId) ?? null) : null,
    hidden: account.hidden,
    importKey: keys.get(id) ?? null,
    liveProducts: stats.get(id)?.productCount ?? 0,
    createdAt: account.createdAt.toISOString(),
  };
}

async function response(id: string, existed = false): Promise<AdminManufacturerResponse> {
  const [manufacturer, importedProductKeys] = await Promise.all([detail(id), repo.findProductKeys(id)]);
  return { manufacturer, importedProductKeys, existed };
}

// ---------------------------------------------------------------- read

export async function listManufacturers(query: AdminManufacturerListQuery): Promise<AdminManufacturerList> {
  const ids = [...(await getManagedSellerIds())];
  const { rows, total } = await listManagedProfiles({ ids, q: query.q, offset: (query.page - 1) * ADMIN_MANUFACTURER_PAGE_SIZE, limit: ADMIN_MANUFACTURER_PAGE_SIZE });
  const pageIds = rows.map((row) => row.userId);
  const [logos, stats, keys, accounts] = await Promise.all([
    getPublicLogoUrls(rows.flatMap((row) => (row.logoUploadId ? [row.logoUploadId] : []))),
    getSellerCatalogStats(pageIds),
    repo.findManufacturerKeys(pageIds),
    Promise.all(pageIds.map((id) => getManagedAccount(id))),
  ]);
  const hidden = new Map(accounts.map((account) => [account.id, account.hidden]));
  return {
    items: rows.map((row) => ({
      id: row.userId,
      companyName: row.companyName,
      logoUrl: row.logoUploadId ? (logos.get(row.logoUploadId) ?? null) : null,
      website: row.website,
      liveProducts: stats.get(row.userId)?.productCount ?? 0,
      hidden: hidden.get(row.userId) ?? false,
      importKey: keys.get(row.userId) ?? null,
      createdAt: row.createdAt.toISOString(),
    })),
    total,
    page: query.page,
    pageSize: ADMIN_MANUFACTURER_PAGE_SIZE,
  };
}

export function getManufacturer(id: string): Promise<AdminManufacturerResponse> {
  return response(id);
}

export async function listManufacturerProducts(id: string, query: ProductListQuery): Promise<ProductListResponse> {
  await requireManaged(id);
  return listProducts(id, query);
}

// ---------------------------------------------------------------- write

/** Add a manufacturer. With an import key already used, the existing one is returned unchanged. */
export async function createManufacturer(actor: AdminActor, input: ManagedManufacturerData & { importKey?: string }, now = new Date()): Promise<AdminManufacturerResponse> {
  const data = managedManufacturerInputSchema.parse(input);
  const result = await repo.inTransaction(async (tx) => {
    if (input.importKey) {
      await repo.lockImportKey(tx, input.importKey);
      const existing = await repo.findImport(input.importKey, tx);
      if (existing) {
        if (existing.kind !== "manufacturer") throw badRequest("This import key belongs to a product.");
        return { id: existing.targetId, existed: true };
      }
    }
    const id = await createManagedManufacturerAccount(tx, data.companyName, now);
    await createManagedProfile(tx, id, data, actor.userId, now);
    if (input.importKey) {
      await repo.insertImport(tx, { importKey: input.importKey, kind: "manufacturer", targetId: id, manufacturerUserId: id, createdBy: actor.userId, createdAt: now });
    }
    await recordAudit(
      { actorUserId: actor.userId, action: "manufacturer.created", entityType: "seller", entityId: id, details: { companyName: data.companyName, importKey: input.importKey ?? null }, ip: actor.ip },
      tx,
    );
    return { id, existed: false };
  });
  if (!result.existed) logger.info({ manufacturerId: result.id, adminId: actor.userId }, "Managed manufacturer created");
  return response(result.id, result.existed);
}

export async function updateManufacturer(actor: AdminActor, id: string, data: ManagedManufacturerData): Promise<AdminManufacturerResponse> {
  const { profile } = await requireManaged(id);
  const before = toData(profile);
  await repo.inTransaction(async (tx) => {
    await updateManagedProfile(tx, id, data);
    if (data.companyName !== profile.companyName) await renameManagedManufacturer(tx, id, data.companyName);
    const changed = (Object.keys(data) as (keyof ManagedManufacturerData)[]).filter((key) => JSON.stringify(data[key]) !== JSON.stringify(before[key]));
    await recordAudit({ actorUserId: actor.userId, action: "manufacturer.updated", entityType: "seller", entityId: id, details: { changed }, ip: actor.ip }, tx);
  });
  return response(id);
}

export async function setHidden(actor: AdminActor, id: string, hidden: boolean): Promise<AdminManufacturerResponse> {
  await requireManaged(id);
  await setManagedManufacturerHidden(id, hidden, actor.userId);
  await recordAudit({ actorUserId: actor.userId, action: hidden ? "manufacturer.hidden" : "manufacturer.shown", entityType: "seller", entityId: id, details: {}, ip: actor.ip });
  return response(id);
}

/**
 * An image for a managed manufacturer: checked and re-encoded by the upload
 * module, owned by the manufacturer's account. A logo is set at once; a
 * product photo waits to be named in a product.
 */
export async function addImage(actor: AdminActor, id: string, purpose: "seller_logo" | "product_photo", bytes: Uint8Array): Promise<{ uploadId: string }> {
  await requireManaged(id);
  const upload = await importManagedImage(id, purpose, bytes);
  if (purpose === "seller_logo") {
    await setManagedLogo(id, upload.id);
    await recordAudit({ actorUserId: actor.userId, action: "manufacturer.logo_set", entityType: "seller", entityId: id, details: { uploadId: upload.id }, ip: actor.ip });
  }
  return { uploadId: upload.id };
}

/**
 * Add a product (catalog rules: validation, photos, limits), and publish it
 * when asked and it has a photo (a live product needs one). With an import
 * key already used, the existing product is returned and nothing changes.
 */
export async function addProduct(
  actor: AdminActor,
  id: string,
  input: { importKey?: string; product: ProductData; publish: boolean },
  now = new Date(),
): Promise<ManagedProductCreateResponse> {
  await requireManaged(id);
  return repo.inTransaction(async (tx) => {
    if (input.importKey) {
      await repo.lockImportKey(tx, input.importKey);
      const existing = await repo.findImport(input.importKey, tx);
      if (existing) {
        if (existing.kind !== "product" || existing.manufacturerUserId !== id) throw badRequest("This import key belongs to something else.");
        return { productId: existing.targetId, status: (await getProduct(id, existing.targetId)).status, existed: true };
      }
    }
    const created = await createProduct(id, input.product, now);
    const product = input.publish && input.product.photoUploadIds.length > 0 ? await changeProductStatus(id, created.id, "publish", now) : created;
    if (input.importKey) {
      await repo.insertImport(tx, { importKey: input.importKey, kind: "product", targetId: product.id, manufacturerUserId: id, createdBy: actor.userId, createdAt: now });
    }
    await recordAudit(
      {
        actorUserId: actor.userId,
        action: "manufacturer.product_created",
        entityType: "product",
        entityId: product.id,
        details: { manufacturerId: id, status: product.status, importKey: input.importKey ?? null },
        ip: actor.ip,
      },
      tx,
    );
    return { productId: product.id, status: product.status, existed: false };
  });
}

export async function changeStatus(actor: AdminActor, id: string, productId: string, action: ProductStatusAction): Promise<{ status: string }> {
  await requireManaged(id);
  const product = await changeProductStatus(id, productId, action);
  await recordAudit({ actorUserId: actor.userId, action: `manufacturer.product_${action}`, entityType: "product", entityId: productId, details: { manufacturerId: id }, ip: actor.ip });
  return { status: product.status };
}
