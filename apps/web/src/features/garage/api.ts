"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import {
  sellerRfqResponseSchema,
  buyerGarageListResponseSchema,
  garageListResponseSchema,
  garagePostResponseSchema,
  type GaragePostCreateInput,
} from "@/schemas";
import { authedRequest, authedRequestNoContent } from "@/features/auth/authed-request";
import { useSession } from "@/features/auth/session";
import { apiRequest, ApiError } from "@/lib/api";

/**
 * Garage (30 Nov 2026). The board and an open post are public (no sign-in).
 * STRICT RULE: the buyer's own posts use only the buyer session and buyer
 * endpoints; their query keys carry the buyer's id.
 */

const BUYER = "buyer" as const;
const PAGE = "24";

function buyerKey(userId: string | undefined) {
  return ["buyer", "garage", userId] as const;
}

const notFound = (error: unknown) => error instanceof ApiError && error.status === 404;

/** The public board: open posts, newest first, a page at a time ("Show more"). */
export function useGarageBoard() {
  return useInfiniteQuery({
    queryKey: ["garage", "board"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: PAGE });
      if (pageParam) params.set("cursor", pageParam);
      return apiRequest(`/v1/garage?${params}`, garageListResponseSchema);
    },
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 30_000,
  });
}

/** One open post, for anyone. */
export function useGaragePost(id: string, enabled = true) {
  return useQuery({
    queryKey: ["garage", "post", id],
    queryFn: async () => (await apiRequest(`/v1/garage/${encodeURIComponent(id)}`, garagePostResponseSchema)).post,
    enabled,
    staleTime: 30_000,
    retry: (count, error) => !notFound(error) && count < 1,
  });
}

/** The signed-in buyer's own posts (every status). */
export function useMyGaragePosts() {
  const session = useSession(BUYER);
  return useInfiniteQuery({
    queryKey: [...buyerKey(session?.user.id), "list"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: PAGE });
      if (pageParam) params.set("cursor", pageParam);
      return authedRequest(BUYER, `/v1/buyer/garage?${params}`, buyerGarageListResponseSchema);
    },
    getNextPageParam: (last) => last.nextCursor,
    enabled: Boolean(session),
  });
}

/** One of the signed-in buyer's own posts; a 404 means it is not theirs. */
export function useMyGaragePost(id: string) {
  const session = useSession(BUYER);
  return useQuery({
    queryKey: [...buyerKey(session?.user.id), "post", id],
    queryFn: async () => (await authedRequest(BUYER, `/v1/buyer/garage/${encodeURIComponent(id)}`, garagePostResponseSchema)).post,
    enabled: Boolean(session),
    retry: (count, error) => !notFound(error) && count < 1,
  });
}

export function useCreateGaragePost() {
  const session = useSession(BUYER);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: GaragePostCreateInput) =>
      (await authedRequest(BUYER, "/v1/buyer/garage", garagePostResponseSchema, { method: "POST", body: input })).post,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: buyerKey(session?.user.id) });
      void queryClient.invalidateQueries({ queryKey: ["garage", "board"] });
    },
  });
}

export function useCloseGaragePost() {
  const session = useSession(BUYER);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      (await authedRequest(BUYER, `/v1/buyer/garage/${encodeURIComponent(id)}/close`, garagePostResponseSchema, { method: "POST" })).post,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: buyerKey(session?.user.id) });
      void queryClient.invalidateQueries({ queryKey: ["garage"] });
    },
  });
}

/**
 * A SELLER's "I have this part" (seller session and seller endpoint only).
 * Answers with the seller's quote request for this post (the first one if
 * they already replied); its chat opens in the seller's Messages.
 */
export function useReplyToGaragePost() {
  const session = useSession("seller");
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (postId: string) =>
      (await authedRequest("seller", `/v1/seller/rfqs/garage/${encodeURIComponent(postId)}/reply`, sellerRfqResponseSchema, { method: "POST" })).rfq,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["seller", "rfqs", session?.user.id] }),
  });
}

/**
 * A signed-in SELLER opened a post (12 Dec 2026): counted once per seller on
 * the server (seller session and endpoint only). Sent once per post per page
 * visit; a failure is ignored (only a count).
 */
export function useRecordGarageView(postId: string, enabled: boolean) {
  const session = useSession("seller");
  const sellerId = session?.user.id;
  useEffect(() => {
    if (!enabled || !sellerId) return;
    const key = `muhrak.garage.viewed.${sellerId}.${postId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // storage blocked: send anyway, the server counts once
    }
    authedRequestNoContent("seller", `/v1/seller/garage/${encodeURIComponent(postId)}/view`, { method: "POST" }).catch(() => undefined);
  }, [enabled, postId, sellerId]);
}
