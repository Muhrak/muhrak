"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  publicProductResponseSchema,
  publicSellerResponseSchema,
  sellerDirectoryResponseSchema,
  sellerModelsResponseSchema,
  sellerProductsResponseSchema,
  type SellerDirectoryQuery,
} from "@/schemas";
import { apiProductFilters, type ProductFilterValues } from "./product-filters";
import { apiRequest } from "@/lib/api";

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
    queryFn: async () => (await apiRequest(`/v1/sellers/${encodeURIComponent(id)}`, publicSellerResponseSchema)).seller,
    staleTime: 60_000,
    retry: (count, error) => !(error instanceof Error && "status" in error && (error as { status: number }).status === 404) && count < 1,
  });
}

export function useSellerProducts(id: string, query: { category?: string; page: number; filters?: ProductFilterValues }) {
  return useQuery({
    queryKey: ["storefront", "seller-products", id, query],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(query.page) });
      if (query.category) params.set("category", query.category);
      if (query.filters) apiProductFilters(params, query.filters);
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
      return apiRequest(`/v1/sellers/${encodeURIComponent(sellerId)}/products/${encodeURIComponent(productId)}`, publicProductResponseSchema);
    },
    staleTime: 60_000,
    retry: (count, error) => !(error instanceof Error && "status" in error && (error as { status: number }).status === 404) && count < 1,
  });
}

/** A store's Model list (8 Dec 2026): live products by code, grouped by category, with a search. */
export function useSellerModels(id: string, query: { q: string; page: number }, enabled = true) {
  return useQuery({
    queryKey: ["storefront", "seller-models", id, query],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(query.page) });
      if (query.q.trim()) params.set("q", query.q.trim());
      return apiRequest(`/v1/sellers/${encodeURIComponent(id)}/models?${params}`, sellerModelsResponseSchema);
    },
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}
