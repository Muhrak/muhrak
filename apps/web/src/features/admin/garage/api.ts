"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminGarageListResponseSchema, adminGaragePostResponseSchema, type AdminGarageView, type AdminRemoveGaragePostInput } from "@/schemas";
import { adminRequest } from "../api";

/** Admin "Garage" (2 Dec 2026): every buyer post; remove one (password + reason, audited, buyer emailed). */

export function useGarageList(view: AdminGarageView, q: string, pageSize = 20) {
  return useInfiniteQuery({
    queryKey: ["admin", "garage", "list", view, q, pageSize],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: String(pageSize), view });
      if (q) params.set("q", q);
      if (pageParam) params.set("cursor", pageParam);
      return adminRequest(`/v1/admin/garage?${params}`, adminGarageListResponseSchema);
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

export function useGaragePostDetail(id: string) {
  return useQuery({
    queryKey: ["admin", "garage", "detail", id],
    queryFn: async () => (await adminRequest(`/v1/admin/garage/${encodeURIComponent(id)}`, adminGaragePostResponseSchema)).post,
  });
}

export function useRemoveGaragePost(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AdminRemoveGaragePostInput) =>
      (await adminRequest(`/v1/admin/garage/${encodeURIComponent(id)}/remove`, adminGaragePostResponseSchema, { method: "POST", body: input })).post,
    onSuccess: (post) => {
      queryClient.setQueryData(["admin", "garage", "detail", id], post);
      void queryClient.invalidateQueries({ queryKey: ["admin", "garage", "list"] });
    },
  });
}
