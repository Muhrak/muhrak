"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminUserDetailSchema,
  adminUserListSchema,
  adminUserStatsSchema,
  type AccountStatus,
  type AdminUserRole,
  type ReinstateUserInput,
  type SuspendUserInput,
} from "@/schemas";
import { adminRequest } from "../api";

export interface UserFilters {
  q: string;
  role?: AdminUserRole;
  status?: AccountStatus;
}

export function useUserStats() {
  return useQuery({ queryKey: ["admin", "users", "stats"], queryFn: () => adminRequest("/v1/admin/users/stats", adminUserStatsSchema) });
}

export function useUserList(filters: UserFilters, pageSize = 20) {
  return useInfiniteQuery({
    queryKey: ["admin", "users", "list", filters.q, filters.role ?? "all", filters.status ?? "all", pageSize],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: String(pageSize) });
      if (filters.q) params.set("q", filters.q);
      if (filters.role) params.set("role", filters.role);
      if (filters.status) params.set("status", filters.status);
      if (pageParam) params.set("cursor", pageParam);
      return adminRequest(`/v1/admin/users?${params}`, adminUserListSchema);
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

export function useUserDetail(userId: string) {
  return useQuery({
    queryKey: ["admin", "users", "detail", userId],
    queryFn: () => adminRequest(`/v1/admin/users/${encodeURIComponent(userId)}`, adminUserDetailSchema),
  });
}

export type UserAction =
  | { kind: "suspend"; input: SuspendUserInput }
  | { kind: "reinstate"; input: ReinstateUserInput }
  | { kind: "sign-out" }
  | { kind: "password-reset" };

/** Every action answers with the fresh detail; lists and counts are refetched. */
export function useUserAction(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: UserAction) =>
      adminRequest(`/v1/admin/users/${encodeURIComponent(userId)}/${action.kind}`, adminUserDetailSchema, {
        method: "POST",
        body: "input" in action ? action.input : {},
      }),
    onSuccess: (detail) => {
      queryClient.setQueryData(["admin", "users", "detail", userId], detail);
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"], predicate: (query) => query.queryKey[2] !== "detail" });
      // A suspended seller leaves the public lists; the seller pages may show it.
      void queryClient.invalidateQueries({ queryKey: ["admin", "sellers"] });
    },
  });
}
