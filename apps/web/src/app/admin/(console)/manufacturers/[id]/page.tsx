import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ManufacturerPage } from "@/features/admin/manufacturers/manufacturer-page";

export const metadata: Metadata = { title: "Manufacturer · Muhrak Admin Console" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AdminManufacturerPage({ params }: PageProps<"/admin/manufacturers/[id]">) {
  return (
    <Suspense fallback={null}>
      <Manufacturer params={params} />
    </Suspense>
  );
}

async function Manufacturer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Only a UUID can name a manufacturer; anything else is a 404 without calling the API.
  if (!UUID.test(id)) notFound();
  return <ManufacturerPage id={id} />;
}
