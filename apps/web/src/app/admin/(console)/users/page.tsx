import type { Metadata } from "next";
import { UsersPage } from "@/features/admin/users/users-page";

export const metadata: Metadata = { title: "Users · Muhrak Admin Console" };

export default function AdminUsersPage() {
  return <UsersPage />;
}
