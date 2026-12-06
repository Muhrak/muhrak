"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useCurrentUser } from "@/features/auth/hooks";

/**
 * Manufacturer accounts (developer decision, 6 Dec 2026): a catalogue and
 * chat with buyers, no quotations, orders or payouts. The API refuses those
 * actions; these helpers only keep the Seller Centre in step.
 */

/** True when the signed-in seller account is a manufacturer. */
export function useIsManufacturer(): boolean {
  return useCurrentUser("seller")?.sellerKind === "manufacturer";
}

/** Where a manufacturer goes instead of a parts-seller page. */
function destination(to: "dashboard" | "conversation"): string {
  if (to === "dashboard") return "/seller/dashboard";
  // A link to one request (RFQ Inbox ?id=) opens its conversation.
  const id = new URLSearchParams(window.location.search).get("id");
  return id ? `/seller/messages?rfq=${encodeURIComponent(id)}` : "/seller/messages";
}

/**
 * A page for parts sellers only (RFQ Inbox, Orders). A manufacturer who
 * opens it (old link, email, typed URL) is sent on instead.
 */
export function PartsSellerOnly({ redirectTo, children }: { redirectTo: "dashboard" | "conversation"; children: ReactNode }) {
  const manufacturer = useIsManufacturer();
  const router = useRouter();
  useEffect(() => {
    if (manufacturer) router.replace(destination(redirectTo));
  }, [manufacturer, redirectTo, router]);
  return manufacturer ? null : children;
}
