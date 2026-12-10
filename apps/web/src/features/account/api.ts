"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authResponseSchema, meResponseSchema, savedAddressResponseSchema, type ChangePasswordInput, type SavedAddressInput, type UpdateProfileInput } from "@/schemas";
import { apiRequest, apiRequestNoContent } from "@/lib/api";
import { authedRequest, authedRequestNoContent, authedSessionChange } from "@/features/auth/authed-request";
import type { AuthSide } from "@/features/auth/paths";
import { saveSession, updateSessionUser, useSession } from "@/features/auth/session";

type MarketSide = Exclude<AuthSide, "admin">;

/** Change the account's name; the stored "signed in as" note follows. */
export function useUpdateProfile(side: MarketSide) {
  return useMutation({
    mutationFn: async (input: UpdateProfileInput) => {
      const { user } = await authedRequest(side, "/v1/auth/account/profile", meResponseSchema, { method: "PATCH", body: input });
      updateSessionUser(side, user);
      return user;
    },
  });
}

/** Change the password. The API signs out every session and gives this device a new one. */
export function useChangePassword(side: MarketSide) {
  return useMutation({
    mutationFn: (input: Omit<ChangePasswordInput, "role">) =>
      authedSessionChange(side, async (accessToken) => {
        const next = await apiRequest("/v1/auth/account/password", authResponseSchema, { method: "POST", body: { ...input, role: side }, accessToken });
        saveSession(side, next);
        return next.user;
      }),
  });
}

/** End every session of the account, this one too. The caller then signs out locally. */
export function useSignOutEverywhere(side: MarketSide) {
  return useMutation({
    mutationFn: () =>
      authedSessionChange(side, (accessToken) =>
        apiRequestNoContent("/v1/auth/account/sign-out-everywhere", { method: "POST", body: { role: side }, accessToken }),
      ),
  });
}

// ---------------------------------------------------------------- buyer: saved delivery address (10 Dec 2026)

const addressKey = (userId: string | undefined) => ["buyer", userId, "saved-address"] as const;

/** The buyer's saved delivery address, or null when none is saved. */
export function useSavedAddress() {
  const session = useSession("buyer");
  return useQuery({
    queryKey: addressKey(session?.user.id),
    queryFn: async () => (await authedRequest("buyer", "/v1/auth/account/address", savedAddressResponseSchema)).address,
    enabled: Boolean(session),
    staleTime: 5 * 60_000,
  });
}

export function useSaveAddress() {
  const session = useSession("buyer");
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SavedAddressInput) =>
      (await authedRequest("buyer", "/v1/auth/account/address", savedAddressResponseSchema, { method: "PUT", body: input })).address,
    onSuccess: (address) => queryClient.setQueryData(addressKey(session?.user.id), address),
  });
}

export function useRemoveAddress() {
  const session = useSession("buyer");
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => authedRequestNoContent("buyer", "/v1/auth/account/address", { method: "DELETE" }),
    onSuccess: () => queryClient.setQueryData(addressKey(session?.user.id), null),
  });
}

/** Email a password reset link to the signed-in account's own email (for "I forgot my current password"). */
export function useSendResetLink() {
  return useMutation({
    mutationFn: (email: string) => apiRequestNoContent("/v1/auth/forgot-password", { method: "POST", body: { email } }),
  });
}
