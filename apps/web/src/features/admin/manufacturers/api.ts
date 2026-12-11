"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  adminManufacturerListSchema,
  adminManufacturerResponseSchema,
  managedImageResponseSchema,
  managedProductCreateResponseSchema,
  productListResponseSchema,
  type CreateManagedManufacturerInput,
  type ManagedManufacturerInput,
  type ManagedProductCreateInput,
  type ProductListFilter,
  type ProductStatusAction,
} from "@/schemas";
import { authedRequest } from "@/features/auth/authed-request";
import { adminRequest } from "../api";

/**
 * Admin "Manufacturers" (11 Dec 2026): manufacturers Muhrak lists and
 * manages itself (no account of their own). Always the admin session.
 */

const base = "/v1/admin/manufacturers";
const one = (id: string) => `${base}/${encodeURIComponent(id)}`;

export function useManufacturerList(q: string, page: number) {
  return useQuery({
    queryKey: ["admin", "manufacturers", "list", q, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page) });
      if (q) params.set("q", q);
      return adminRequest(`${base}?${params}`, adminManufacturerListSchema);
    },
    placeholderData: keepPreviousData,
  });
}

export function useManufacturer(id: string | null) {
  return useQuery({
    queryKey: ["admin", "manufacturers", "detail", id],
    queryFn: () => adminRequest(one(id ?? ""), adminManufacturerResponseSchema),
    enabled: id !== null,
  });
}

export function useManufacturerProducts(id: string, filter: ProductListFilter, cursor: string | null) {
  return useQuery({
    queryKey: ["admin", "manufacturers", "products", id, filter, cursor],
    queryFn: () => {
      const params = new URLSearchParams({ filter, limit: "20" });
      if (cursor) params.set("cursor", cursor);
      return adminRequest(`${one(id)}/products?${params}`, productListResponseSchema);
    },
    placeholderData: keepPreviousData,
  });
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["admin", "manufacturers"] });
}

export function useCreateManufacturer() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (input: CreateManagedManufacturerInput) => createManufacturer(input), onSuccess: () => void refresh() });
}

export function useUpdateManufacturer(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (input: ManagedManufacturerInput) => adminRequest(one(id), adminManufacturerResponseSchema, { method: "PUT", body: input }),
    onSuccess: () => void refresh(),
  });
}

export function useSetHidden(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (hidden: boolean) => adminRequest(`${one(id)}/hidden`, adminManufacturerResponseSchema, { method: "POST", body: { hidden } }),
    onSuccess: () => void refresh(),
  });
}

export function useUploadLogo(id: string) {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (file: Blob) => uploadImage(id, "seller_logo", file), onSuccess: () => void refresh() });
}

export function useProductStatus(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ productId, action }: { productId: string; action: ProductStatusAction }) =>
      adminRequest(`${one(id)}/products/${encodeURIComponent(productId)}/status`, z.object({ status: z.string() }), { method: "POST", body: { action } }),
    onSuccess: () => void refresh(),
  });
}

// ---------------------------------------------------------------- plain calls (the import runs them one by one)

export function createManufacturer(input: CreateManagedManufacturerInput) {
  return adminRequest(base, adminManufacturerResponseSchema, { method: "POST", body: input });
}

/** The image bytes as the body; the API checks the real type and re-encodes it. */
export function uploadImage(id: string, purpose: "seller_logo" | "product_photo", file: Blob) {
  const contentType = file.type || "application/octet-stream";
  return authedRequest("admin", `${one(id)}/images?purpose=${purpose}`, managedImageResponseSchema, { method: "POST", rawBody: { contentType, data: file } });
}

export function createProduct(id: string, input: ManagedProductCreateInput) {
  return adminRequest(`${one(id)}/products`, managedProductCreateResponseSchema, { method: "POST", body: input });
}
