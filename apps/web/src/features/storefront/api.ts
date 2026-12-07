"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  publicProductResponseSchema,
  publicSellerResponseSchema,
  sellerDirectoryResponseSchema,
  sellerProductsResponseSchema,
  STOREFRONT_PAGE_SIZE,
  type SellerDirectoryQuery,
} from "@/schemas";
import { ApiError, apiRequest } from "@/lib/api";
import { isSampleSeller, SAMPLE_SELLER, sampleProduct, sampleProducts } from "./sample-manufacturer";

/** Public storefront data (no sign-in; nothing personal). */

export function useSellerDirectory(
  query: { q?: string; category?: string; kind?: SellerDirectoryQuery["kind"]; sort: SellerDirectoryQuery["sort"]; page: number },
  enabled = true,
) {
  return useQuery({
    enabled,
    queryKey: ["storefront", "directory", query],
    queryFn: () => {
      const params = new URLSearchParams({ sort: query.sort, page: String(query.page) });
      if (query.q) params.set("q", query.q);
      if (query.category) params.set("category", query.category);
      if (query.kind) params.set("kind", query.kind);
      return apiRequest(`/v1/sellers?${params}`, sellerDirectoryResponseSchema);
    },
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export function usePublicSeller(id: string) {
  return useQuery({
    queryKey: ["storefront", "seller", id],
    // The UI-only sample manufacturer (7 Dec 2026) is answered here, never by the API.
    queryFn: async () => (isSampleSeller(id) ? SAMPLE_SELLER : (await apiRequest(`/v1/sellers/${encodeURIComponent(id)}`, publicSellerResponseSchema)).seller),
    staleTime: 60_000,
    retry: (count, error) => !(error instanceof Error && "status" in error && (error as { status: number }).status === 404) && count < 1,
  });
}

export function useSellerProducts(id: string, query: { category?: string; page: number }) {
  return useQuery({
    queryKey: ["storefront", "seller-products", id, query],
    queryFn: async () => {
      if (isSampleSeller(id)) return sampleProducts(query, STOREFRONT_PAGE_SIZE);
      const params = new URLSearchParams({ page: String(query.page) });
      if (query.category) params.set("category", query.category);
      return apiRequest(`/v1/sellers/${encodeURIComponent(id)}/products?${params}`, sellerProductsResponseSchema);
    },
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

/** One live product of a verified seller, with the seller's public name, place and logo. */
export function usePublicSellerProduct(sellerId: string, productId: string) {
  return useQuery({
    queryKey: ["storefront", "product", sellerId, productId],
    queryFn: async () => {
      if (isSampleSeller(sellerId)) {
        const sample = sampleProduct(productId);
        if (!sample) throw new ApiError(404, "not_found", "Product not found");
        return sample;
      }
      return apiRequest(`/v1/sellers/${encodeURIComponent(sellerId)}/products/${encodeURIComponent(productId)}`, publicProductResponseSchema);
    },
    staleTime: 60_000,
    retry: (count, error) => !(error instanceof Error && "status" in error && (error as { status: number }).status === 404) && count < 1,
  });
}
