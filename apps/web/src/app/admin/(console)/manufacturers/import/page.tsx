import type { Metadata } from "next";
import { ImportPage } from "@/features/admin/manufacturers/import-page";

export const metadata: Metadata = { title: "Import manufacturers · Muhrak Admin Console" };

export default function AdminImportManufacturersPage() {
  return <ImportPage />;
}
