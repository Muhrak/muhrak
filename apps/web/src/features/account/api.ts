"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addressListResponseSchema,
  addressResponseSchema,
  authResponseSchema,
  meResponseSchema,
  phoneCheckCodeResponseSchema,
  phoneSendCodeResponseSchema,
  type Address,
  type AddressInput,
  type ChangePasswordInput,
  type UpdateProfileInput,
} from "@/schemas";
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

// ---------------------------------------------------------------- buyer: delivery addresses (up to 3, 10 Dec 2026)

export const addressesKey = (userId: string | undefined) => ["buyer", userId, "addresses"] as const;

/** The buyer's saved addresses (default first) and the most allowed. */
export function useAddresses() {
  const session = useSession("buyer");
  return useQuery({
    queryKey: addressesKey(session?.user.id),
    queryFn: () => authedRequest("buyer", "/v1/auth/account/addresses", addressListResponseSchema),
    enabled: Boolean(session),
    staleTime: 60_000,
  });
}

/** Every address change reloads the list (a new default or a removed default changes other rows too). */
function useAddressMutation<TInput>(run: (input: TInput) => Promise<Address | void>) {
  const session = useSession("buyer");
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSettled: () => queryClient.invalidateQueries({ queryKey: addressesKey(session?.user.id) }),
  });
}

export function useCreateAddress() {
  return useAddressMutation(async (input: AddressInput) =>
    (await authedRequest("buyer", "/v1/auth/account/addresses", addressResponseSchema, { method: "POST", body: input })).address,
  );
}

export function useUpdateAddress() {
  return useAddressMutation(async ({ id, input }: { id: string; input: AddressInput }) =>
    (await authedRequest("buyer", `/v1/auth/account/addresses/${encodeURIComponent(id)}`, addressResponseSchema, { method: "PUT", body: input })).address,
  );
}

export function useSetDefaultAddress() {
  return useAddressMutation(async (id: string) =>
    (await authedRequest("buyer", `/v1/auth/account/addresses/${encodeURIComponent(id)}/default`, addressResponseSchema, { method: "POST" })).address,
  );
}

export function useDeleteAddress() {
  return useAddressMutation((id: string) => authedRequestNoContent("buyer", `/v1/auth/account/addresses/${encodeURIComponent(id)}`, { method: "DELETE" }));
}

// ---------------------------------------------------------------- buyer: mobile verification by SMS code (10 Dec 2026)

/** Ask for a 6-digit code by SMS to an Oman mobile ("+968XXXXXXXX"). */
export function useSendPhoneCode() {
  return useMutation({
    mutationFn: (phone: string) => authedRequest("buyer", "/v1/auth/account/phone/send-code", phoneSendCodeResponseSchema, { method: "POST", body: { phone } }),
  });
}

/** Check the code; a right one marks the number verified, so the address list (its "verified" marks) reloads. */
export function useCheckPhoneCode() {
  const session = useSession("buyer");
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { phone: string; code: string }) =>
      authedRequest("buyer", "/v1/auth/account/phone/check-code", phoneCheckCodeResponseSchema, { method: "POST", body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: addressesKey(session?.user.id) }),
  });
}

/** Email a password reset link to the signed-in account's own email (for "I forgot my current password"). */
export function useSendResetLink() {
  return useMutation({
    mutationFn: (email: string) => apiRequestNoContent("/v1/auth/forgot-password", { method: "POST", body: { email } }),
  });
}
