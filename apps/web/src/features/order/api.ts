"use client";

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  lastDeliveryResponseSchema,
  orderListResponseSchema,
  orderResponseSchema,
  payStartResponseSchema,
  sellerSalesSummarySchema,
  type SellerSalesRange,
  type OrderCreateInput,
  type TestPaymentComplete,
} from "@/schemas";
import { authedRequest } from "@/features/auth/authed-request";
import type { PortalSide } from "@/features/auth/paths";
import { useSession } from "@/features/auth/session";

/**
 * Orders and payments (Day 12). STRICT RULE: every call goes out with the
 * session of the side named (buyer or seller), never the other one; query
 * keys carry the side and the user id. The server decides every amount and
 * checks the caller owns the order.
 */

export function ordersKey(side: PortalSide, userId: string | undefined) {
  return [side, "orders", userId] as const;
}

export function useOrders(side: PortalSide) {
  const session = useSession(side);
  return useInfiniteQuery({
    queryKey: [...ordersKey(side, session?.user.id), "list"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: "20" });
      if (pageParam) params.set("cursor", pageParam);
      return authedRequest(side, `/v1/${side}/orders?${params}`, orderListResponseSchema);
    },
    getNextPageParam: (last) => last.nextCursor,
    enabled: Boolean(session),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
}

/** The seller's own sales and money for the dashboard (seller session only; the server reads only this seller's orders). */
export function useSellerSales(range: SellerSalesRange) {
  const session = useSession("seller");
  return useQuery({
    queryKey: [...ordersKey("seller", session?.user.id), "sales", range],
    queryFn: () => authedRequest("seller", `/v1/seller/orders/summary?range=${range}`, sellerSalesSummarySchema),
    enabled: Boolean(session),
    placeholderData: keepPreviousData,
    refetchInterval: 5 * 60_000,
  });
}

/** One order. `checking`: poll every 2 s while waiting for the gateway's confirmation. */
export function useOrder(side: PortalSide, id: string | null, options: { checking?: boolean } = {}) {
  const session = useSession(side);
  return useQuery({
    queryKey: [...ordersKey(side, session?.user.id), "detail", id],
    queryFn: async () => (await authedRequest(side, `/v1/${side}/orders/${encodeURIComponent(id!)}`, orderResponseSchema)).order,
    enabled: Boolean(session && id),
    retry: false,
    refetchInterval: (query) => (options.checking && query.state.data?.status === "awaiting_payment" ? 2000 : false),
  });
}

/** Buyer: the address of their last order, to fill in the next one. */
export function useLastDelivery() {
  const session = useSession("buyer");
  return useQuery({
    queryKey: [...ordersKey("buyer", session?.user.id), "last-delivery"],
    queryFn: async () => (await authedRequest("buyer", "/v1/buyer/orders/last-delivery", lastDeliveryResponseSchema)).delivery,
    enabled: Boolean(session),
    staleTime: Infinity,
  });
}

function useInvalidateBuyer() {
  const session = useSession("buyer");
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ordersKey("buyer", session?.user.id) });
    void queryClient.invalidateQueries({ queryKey: ["buyer", "quotes", session?.user.id] });
  };
}

/** Buyer: confirm a quotation as an order. */
export function useCreateOrder() {
  const invalidate = useInvalidateBuyer();
  return useMutation({
    mutationFn: async (input: OrderCreateInput) => (await authedRequest("buyer", "/v1/buyer/orders", orderResponseSchema, { method: "POST", body: input })).order,
    onSettled: invalidate,
  });
}

/** Buyer: cancel (online: before paying; cash: before it ships). */
export function useCancelOrder() {
  const invalidate = useInvalidateBuyer();
  return useMutation({
    mutationFn: async (id: string) => (await authedRequest("buyer", `/v1/buyer/orders/${encodeURIComponent(id)}/cancel`, orderResponseSchema, { method: "POST" })).order,
    onSettled: invalidate,
  });
}

/** Buyer: open the gateway's checkout for an order. The caller sends the browser to `checkoutUrl`. */
export function startPayment(orderId: string) {
  return authedRequest("buyer", `/v1/buyer/orders/${encodeURIComponent(orderId)}/pay`, payStartResponseSchema, { method: "POST" });
}

/** Buyer, TEST gateway only: finish a test payment (the API sends a signed webhook through the normal path). */
export function completeTestPayment(paymentId: string, outcome: TestPaymentComplete["outcome"]) {
  return authedRequest("buyer", `/v1/buyer/payments/${encodeURIComponent(paymentId)}/test-complete`, z.object({ outcome: z.string() }), {
    method: "POST",
    body: { outcome },
  });
}

// ---------------------------------------------------------------- seller: cash orders (Day 13)

function useInvalidateSeller() {
  const session = useSession("seller");
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ordersKey("seller", session?.user.id) });
    // A declined order withdraws its quotation.
    void queryClient.invalidateQueries({ queryKey: ["seller", "quotes", session?.user.id] });
  };
}

/** Seller: accept a placed cash order (then the address shows). */
export function useConfirmOrder() {
  const invalidate = useInvalidateSeller();
  return useMutation({
    mutationFn: async (id: string) => (await authedRequest("seller", `/v1/seller/orders/${encodeURIComponent(id)}/confirm`, orderResponseSchema, { method: "POST" })).order,
    onSettled: invalidate,
  });
}

/** Seller: turn a placed cash order down, saying why (the buyer sees the reason). */
export function useDeclineOrder() {
  const invalidate = useInvalidateSeller();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) =>
      (await authedRequest("seller", `/v1/seller/orders/${encodeURIComponent(id)}/decline`, orderResponseSchema, { method: "POST", body: { reason } })).order,
    onSettled: invalidate,
  });
}

// ---------------------------------------------------------------- fulfilment (Day 14)

/** Seller: one fulfilment step (pack, ship, deliver, refuse). */
export function useSellerStep() {
  const invalidate = useInvalidateSeller();
  return useMutation({
    mutationFn: async (input: { id: string; step: "pack" | "ship" | "deliver" | "refuse"; body?: Record<string, unknown> }) =>
      (
        await authedRequest("seller", `/v1/seller/orders/${encodeURIComponent(input.id)}/${input.step}`, orderResponseSchema, {
          method: "POST",
          body: input.body ?? (input.step === "ship" ? {} : undefined),
        })
      ).order,
    onSettled: invalidate,
  });
}

/** Buyer: confirm receipt, or report a problem. */
export function useBuyerStep() {
  const invalidate = useInvalidateBuyer();
  return useMutation({
    mutationFn: async (input: { id: string; step: "receive" | "problem"; note?: string }) =>
      (
        await authedRequest("buyer", `/v1/buyer/orders/${encodeURIComponent(input.id)}/${input.step}`, orderResponseSchema, {
          method: "POST",
          body: input.step === "problem" ? { note: input.note } : undefined,
        })
      ).order,
    onSettled: invalidate,
  });
}
