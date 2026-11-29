import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductPage } from "@/features/storefront/product-page";

export const metadata: Metadata = { title: "Product · Muhrak" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function SellerProductPage({ params }: PageProps<"/sellers/[id]/products/[productId]">) {
  return (
    <Suspense fallback={null}>
      <Product params={params} />
    </Suspense>
  );
}

async function Product({ params }: { params: Promise<{ id: string; productId: string }> }) {
  const { id, productId } = await params;
  // Only UUIDs can name a seller and a product; anything else is a 404 without calling the API.
  if (!UUID.test(id) || !UUID.test(productId)) notFound();
  return <ProductPage sellerId={id} productId={productId} />;
}
