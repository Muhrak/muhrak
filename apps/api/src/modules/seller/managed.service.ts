import type { ManagedManufacturerData } from "../../schemas";
import type { SellerProfileRow } from "../../db/schema";
import { notFound } from "../../shared/errors";
import { attachUpload } from "../upload";
import * as repo from "./seller.repository";

/**
 * Company profiles of Muhrak-managed manufacturers (11 Dec 2026), written by
 * an admin. Same table as every seller; they start verified (Muhrak lists
 * them itself; there is nothing to review) and never go through the review
 * state machine. What the company never gave stays empty: buyers see
 * "Not available". The caller (the manufacturers module) checks the
 * account is a managed one and writes the audit log.
 */

export type ManagedProfile = Pick<SellerProfileRow, "userId" | "companyName" | "about" | "website" | "phone" | "country" | "city" | "brands" | "logoUploadId" | "createdAt">;

function fields(data: ManagedManufacturerData) {
  return {
    companyName: data.companyName,
    about: data.about,
    website: data.website,
    // Required columns for account sellers; empty = not available.
    phone: data.phone ?? "",
    country: data.country ?? "",
    city: data.city ?? "",
    brands: data.brands,
  };
}

export async function createManagedProfile(tx: repo.Tx, userId: string, data: ManagedManufacturerData, adminUserId: string, at = new Date()): Promise<void> {
  const row = await repo.insertProfile(tx, {
    userId,
    ...fields(data),
    vatRegistered: false,
    verificationStatus: "approved",
    reviewedAt: at,
    reviewedBy: adminUserId,
    createdAt: at,
    updatedAt: at,
  });
  if (!row) throw new Error("Managed manufacturer profile already exists");
}

export async function updateManagedProfile(tx: repo.Tx, userId: string, data: ManagedManufacturerData): Promise<void> {
  if (!(await repo.lockProfile(tx, userId))) throw notFound("Manufacturer not found");
  await repo.updateProfile(tx, userId, fields(data));
}

/** Use a ready logo upload owned by the manufacturer's account. */
export async function setManagedLogo(userId: string, uploadId: string): Promise<void> {
  await attachUpload(userId, uploadId, "seller_logo");
  await repo.inTransaction(async (tx) => {
    if (!(await repo.lockProfile(tx, userId))) throw notFound("Manufacturer not found");
    await repo.updateProfile(tx, userId, { logoUploadId: uploadId });
  });
}

export async function getManagedProfile(userId: string): Promise<ManagedProfile | undefined> {
  return repo.findProfile(userId);
}

/** One page by name among the given managed ids; `q` matches the name or a brand. */
export async function listManagedProfiles(input: { ids: string[]; q: string | undefined; offset: number; limit: number }): Promise<{ rows: ManagedProfile[]; total: number }> {
  const pattern = input.q ? `%${input.q.replace(/[\\%_]/g, (char) => `\\${char}`)}%` : null;
  return repo.listProfilesAmong({ ids: input.ids, pattern, offset: input.offset, limit: input.limit });
}

export { inTransaction as inSellerTransaction } from "./seller.repository";
