import type { Metadata } from "next";
import { LoginForm } from "@/features/admin/login-form";
import { AuthShell } from "@/features/auth/auth-shell";

export const metadata: Metadata = { title: "Log in · Muhrak Admin Console" };

/**
 * Admin login in the buyer/seller login layout (developer requests, 6 Dec
 * 2026): the whole page in the admin black, the panel with only the Muhrak
 * logo and "Admin Console", the form with no extra text.
 */
export default function AdminLoginPage() {
  return (
    <div className="flex-1 bg-sidebar-bg font-sans text-white">
      <AuthShell side="admin" title="Log In Admin Account">
        <LoginForm />
      </AuthShell>
    </div>
  );
}
