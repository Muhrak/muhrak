"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fileLinkSchema,
  publicStoreDocumentListResponseSchema,
  storeDocumentListResponseSchema,
  storeDocumentResponseSchema,
  type StoreDocument,
  type StoreDocumentInput,
  type StoreDocumentType,
  type StoreDocumentUpdate,
} from "@/schemas";
import { authedRequest, authedRequestNoContent } from "@/features/auth/authed-request";
import { useSession } from "@/features/auth/session";
import { apiRequest } from "@/lib/api";

/**
 * Store documents (8 Dec 2026): the public PDFs of the store's Data Room.
 * Seller hooks go out with the SELLER session only; the public ones need no
 * sign-in. Not the verification documents (features/seller/verification.tsx).
 */

const SIDE = "seller" as const;

function ownKey(userId: string | undefined) {
  return ["seller", "store-documents", userId] as const;
}

export function useOwnDocuments() {
  const session = useSession(SIDE);
  return useQuery({
    queryKey: ownKey(session?.user.id),
    queryFn: () => authedRequest(SIDE, "/v1/seller/store-documents", storeDocumentListResponseSchema),
    enabled: Boolean(session),
  });
}

/** After any change: the list, and the public views a seller may have open in another tab. */
function useRefresh() {
  const client = useQueryClient();
  const session = useSession(SIDE);
  return () => {
    void client.invalidateQueries({ queryKey: ownKey(session?.user.id) });
    void client.invalidateQueries({ queryKey: ["public", "store-documents"] });
  };
}

export function useCreateDocument() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (input: StoreDocumentInput): Promise<StoreDocument> =>
      (await authedRequest(SIDE, "/v1/seller/store-documents", storeDocumentResponseSchema, { method: "POST", body: input })).document,
    onSuccess: refresh,
  });
}

export function useUpdateDocument() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: StoreDocumentUpdate }): Promise<StoreDocument> =>
      (await authedRequest(SIDE, `/v1/seller/store-documents/${encodeURIComponent(id)}`, storeDocumentResponseSchema, { method: "PATCH", body: input }))
        .document,
    onSuccess: refresh,
  });
}

export function useDeleteDocument() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (id: string) => authedRequestNoContent(SIDE, `/v1/seller/store-documents/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
}

/** Link (or unlink) one of the seller's documents to one of their products. */
export function useLinkDocument() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ id, productId, linked }: { id: string; productId: string; linked: boolean }): Promise<StoreDocument> =>
      (
        await authedRequest(
          SIDE,
          `/v1/seller/store-documents/${encodeURIComponent(id)}/products/${encodeURIComponent(productId)}`,
          storeDocumentResponseSchema,
          { method: linked ? "PUT" : "DELETE" },
        )
      ).document,
    onSuccess: refresh,
  });
}

/** A 5-minute link to the seller's own document (preview in the Seller Centre). */
export function getOwnDocumentLink(id: string) {
  return authedRequest(SIDE, `/v1/seller/store-documents/${encodeURIComponent(id)}/file`, fileLinkSchema);
}

// ---------------------------------------------------------------- public

export function useStoreDocuments(sellerId: string, type: StoreDocumentType | null) {
  return useQuery({
    queryKey: ["public", "store-documents", sellerId, type],
    queryFn: () =>
      apiRequest(
        `/v1/sellers/${encodeURIComponent(sellerId)}/store-documents${type ? `?type=${type}` : ""}`,
        publicStoreDocumentListResponseSchema,
      ),
    staleTime: 60_000,
  });
}

export function useProductDocuments(sellerId: string, productId: string) {
  return useQuery({
    queryKey: ["public", "store-documents", sellerId, "product", productId],
    queryFn: () =>
      apiRequest(
        `/v1/sellers/${encodeURIComponent(sellerId)}/products/${encodeURIComponent(productId)}/store-documents`,
        publicStoreDocumentListResponseSchema,
      ),
    staleTime: 60_000,
  });
}

/** The public download: the API checks the store is live, then sends the browser to a 5-minute link. */
export function publicDocumentHref(sellerId: string, documentId: string): string {
  return `/api/v1/sellers/${encodeURIComponent(sellerId)}/store-documents/${encodeURIComponent(documentId)}/file`;
}

export function fileSizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function dateLabel(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
