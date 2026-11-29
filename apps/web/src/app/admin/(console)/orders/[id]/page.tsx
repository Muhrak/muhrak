import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { OrderPage } from "@/features/admin/orders/order-page";

export const metadata: Metadata = { title: "Order · Muhrak Admin Console" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AdminOrderPage({ params }: PageProps<"/admin/orders/[id]">) {
  return (
    <Suspense fallback={null}>
      <Order params={params} />
    </Suspense>
  );
}

async function Order({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Only a UUID can name an order; anything else is a 404 without calling the API.
  if (!UUID.test(id)) notFound();
  return <OrderPage orderId={id} />;
}
