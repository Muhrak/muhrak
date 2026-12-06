import type { Metadata } from "next";
import { Suspense } from "react";
import { OrdersPage } from "@/features/order/orders-page";
import { PartsSellerOnly } from "@/features/seller/kind";

export const metadata: Metadata = { title: "Orders · Muhrak Seller Centre" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PartsSellerOnly redirectTo="dashboard">
        <OrdersPage side="seller" />
      </PartsSellerOnly>
    </Suspense>
  );
}
