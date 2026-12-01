import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SellerGaragePostPage } from "@/features/garage/post-page";

export const metadata: Metadata = {
  title: "Garage post · Muhrak for sellers",
  description: "A part a buyer is looking for on Muhrak.",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function SellerGaragePost({ params }: PageProps<"/sell/garage/[id]">) {
  return (
    <Suspense fallback={null}>
      <Post params={params} />
    </Suspense>
  );
}

async function Post({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Only a UUID can name a post; anything else is a 404 without calling the API.
  if (!UUID.test(id)) notFound();
  return <SellerGaragePostPage id={id} />;
}
