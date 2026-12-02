import type { AccountStatus, AdminUserEvent, AdminUserRole } from "@/schemas";
import type { Tone } from "../sellers/parts";
import { MailWarning, ShoppingCart, Store, UserCheck, UserX, type LucideIcon } from "lucide-react";

export const ROLE_LABEL: Record<AdminUserRole, string> = { buyer: "Buyer", seller: "Seller" };

export const ACCOUNT_STATUS: Record<AccountStatus, { label: string; tone: Tone; icon: LucideIcon }> = {
  active: { label: "Active", tone: "success", icon: UserCheck },
  unverified: { label: "Email not verified", tone: "neutral", icon: MailWarning },
  suspended: { label: "Suspended", tone: "danger", icon: UserX },
};

/** The account's side, as an icon with its name (buyer: a cart, seller: a shop). */
export const ROLE_ICON: Record<AdminUserRole, LucideIcon> = { buyer: ShoppingCart, seller: Store };

export const EVENT_LABEL: Record<AdminUserEvent["action"], string> = {
  suspended: "Suspended",
  reinstated: "Reinstated",
  signed_out: "Signed out of all devices",
  password_reset_sent: "Password reset link sent",
};

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
