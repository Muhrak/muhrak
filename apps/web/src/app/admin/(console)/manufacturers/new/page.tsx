import type { Metadata } from "next";
import { ManufacturerPage } from "@/features/admin/manufacturers/manufacturer-page";

export const metadata: Metadata = { title: "Add manufacturer · Muhrak Admin Console" };

export default function AdminNewManufacturerPage() {
  return <ManufacturerPage id={null} />;
}
