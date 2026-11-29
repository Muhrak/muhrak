import type { AccountStatus, AdminUserEvent, AdminUserRole } from "@/schemas";
import type { Tone } from "../sellers/parts";

export const ROLE_LABEL: Record<AdminUserRole, string> = { buyer: "Buyer", seller: "Seller" };

export const ACCOUNT_STATUS: Record<AccountStatus, { label: string; tone: Tone }> = {
  active: { label: "Active", tone: "success" },
  unverified: { label: "Email not verified", tone: "neutral" },
  suspended: { label: "Suspended", tone: "danger" },
};

export const EVENT_LABEL: Record<AdminUserEvent["action"], string> = {
  suspended: "Suspended",
  reinstated: "Reinstated",
  signed_out: "Signed out of all devices",
  password_reset_sent: "Password reset link sent",
};

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
