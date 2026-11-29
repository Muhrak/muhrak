"use client";

import { useMutation } from "@tanstack/react-query";
import { authResponseSchema, meResponseSchema, type ChangePasswordInput, type UpdateProfileInput } from "@/schemas";
import { apiRequest, apiRequestNoContent } from "@/lib/api";
import { authedRequest, authedSessionChange } from "@/features/auth/authed-request";
import type { AuthSide } from "@/features/auth/paths";
import { saveSession, updateSessionUser } from "@/features/auth/session";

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
