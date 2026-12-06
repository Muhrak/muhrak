import type { Metadata } from "next";
import { Suspense } from "react";
import { SellersDirectory } from "@/features/storefront/sellers-directory";

export const metadata: Metadata = {
  title: "Manufacturers · Muhrak",
  description: "Verified manufacturers in Oman: browse their catalogues and message them about bulk orders.",
};

/** Same page as Sellers, for manufacturer accounts (developer request, 6 Dec 2026). Their store pages stay at /sellers/[id]. */
export default function ManufacturersPage() {
  return (
    <Suspense fallback={null}>
      <SellersDirectory kind="manufacturer" />
    </Suspense>
  );
}
