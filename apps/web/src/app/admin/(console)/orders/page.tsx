import type { Metadata } from "next";
import { OrdersPage } from "@/features/admin/orders/orders-page";

export const metadata: Metadata = { title: "Orders · Muhrak Admin Console" };

export default function AdminOrdersPage() {
  return <OrdersPage />;
}
