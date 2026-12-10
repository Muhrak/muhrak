import type { Metadata } from "next";
import { AccountPage } from "@/features/account/account-page";

export const metadata: Metadata = { title: "Account · Muhrak Buyer Centre" };

export default function Page() {
  return <AccountPage />;
}
