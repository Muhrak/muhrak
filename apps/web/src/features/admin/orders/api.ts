"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminOrderDetailSchema,
  adminOrderListSchema,
  adminOrderStatsSchema,
  type AdminCancelOrderInput,
  type AdminOrderNoteInput,
  type AdminOrderView,
  type AdminResolveProblemInput,
} from "@/schemas";
import { adminRequest } from "../api";

export function useOrderStats() {
  // Also the sidebar's problem count: kept fresh like the sellers' queue count.
  return useQuery({ queryKey: ["admin", "orders", "stats"], queryFn: () => adminRequest("/v1/admin/orders/stats", adminOrderStatsSchema), refetchInterval: 60_000 });
}

export function useOrderList(view: AdminOrderView, q: string, pageSize = 20) {
  return useInfiniteQuery({
    queryKey: ["admin", "orders", "list", view, q, pageSize],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: String(pageSize), view });
      if (q) params.set("q", q);
      if (pageParam) params.set("cursor", pageParam);
      return adminRequest(`/v1/admin/orders?${params}`, adminOrderListSchema);
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

export function useOrderDetail(id: string) {
  return useQuery({
    queryKey: ["admin", "orders", "detail", id],
    queryFn: () => adminRequest(`/v1/admin/orders/${encodeURIComponent(id)}`, adminOrderDetailSchema),
  });
}

export type OrderAdminAction =
  | { kind: "cancel"; input: AdminCancelOrderInput }
  | { kind: "resolve"; input: AdminResolveProblemInput }
  | { kind: "notes"; input: AdminOrderNoteInput };

/** Every action answers with the fresh detail; lists and counts are refetched. */
export function useOrderAction(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: OrderAdminAction) =>
      adminRequest(`/v1/admin/orders/${encodeURIComponent(id)}/${action.kind}`, adminOrderDetailSchema, { method: "POST", body: action.input }),
    onSuccess: (detail) => {
      queryClient.setQueryData(["admin", "orders", "detail", id], detail);
      void queryClient.invalidateQueries({ queryKey: ["admin", "orders"], predicate: (query) => query.queryKey[2] !== "detail" });
    },
  });
}
