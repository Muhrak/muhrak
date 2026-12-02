import type { Metadata } from "next";
import { SettingsPage } from "@/features/account/settings-page";

export const metadata: Metadata = { title: "Settings · Muhrak Seller Centre" };

/** The seller's account settings (name, password, signed-in devices), opened from the account menu (2 Dec 2026). */
export default function Page() {
  return <SettingsPage side="seller" />;
}
