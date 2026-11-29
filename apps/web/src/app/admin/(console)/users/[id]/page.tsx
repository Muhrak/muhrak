import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { UserPage } from "@/features/admin/users/user-page";

export const metadata: Metadata = { title: "User · Muhrak Admin Console" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AdminUserPage({ params }: PageProps<"/admin/users/[id]">) {
  return (
    <Suspense fallback={null}>
      <User params={params} />
    </Suspense>
  );
}

async function User({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Only a UUID can name a user; anything else is a 404 without calling the API.
  if (!UUID.test(id)) notFound();
  return <UserPage userId={id} />;
}
