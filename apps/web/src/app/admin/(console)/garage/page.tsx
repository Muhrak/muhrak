import type { Metadata } from "next";
import { GaragePage } from "@/features/admin/garage/garage-page";

export const metadata: Metadata = { title: "Garage · Muhrak Admin Console" };

export default function AdminGaragePage() {
  return <GaragePage />;
}
