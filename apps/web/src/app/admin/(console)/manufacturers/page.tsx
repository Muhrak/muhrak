import type { Metadata } from "next";
import { ManufacturersPage } from "@/features/admin/manufacturers/manufacturers-page";

export const metadata: Metadata = { title: "Manufacturers · Muhrak Admin Console" };

export default function AdminManufacturersPage() {
  return <ManufacturersPage />;
}
