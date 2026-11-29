import type { Metadata } from "next";
import { SettingsPage } from "@/features/account/settings-page";

export const metadata: Metadata = { title: "Settings · Muhrak Buyer Centre" };

export default function Page() {
  return <SettingsPage side="buyer" />;
}
