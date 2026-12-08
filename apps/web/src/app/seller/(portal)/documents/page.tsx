import type { Metadata } from "next";
import { DocumentsPage } from "@/features/documents/documents-page";

export const metadata: Metadata = { title: "Documents · Muhrak Seller Centre" };

export default function SellerDocumentsPage() {
  return <DocumentsPage />;
}
