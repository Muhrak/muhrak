import type { Metadata } from "next";
import { History, KeyRound, ShieldCheck } from "lucide-react";
import { LoginForm } from "@/features/admin/login-form";
import { AuthShell } from "@/features/auth/auth-shell";

export const metadata: Metadata = { title: "Log in · Muhrak Admin Console" };

/** How staff access is protected: shown on the panel so admins know what to expect (6 Dec 2026). */
const HIGHLIGHTS = [
  { icon: <KeyRound />, title: "Password and authenticator code", text: "Both are needed. Each code works once." },
  { icon: <ShieldCheck />, title: "Separate admin session", text: "Kept apart from buyer and seller accounts. Repeated wrong tries are blocked." },
  { icon: <History />, title: "Every action is recorded", text: "Reviews, suspensions and order decisions go into the audit log." },
] as const;

/**
 * Admin login in the same layout as the buyer and seller logins (developer
 * request, 6 Dec 2026): the site font and light canvas like them, a dark
 * panel in the Admin Console gradient for staff.
 */
export default function AdminLoginPage() {
  return (
    <div className="flex-1 bg-canvas font-sans text-ink">
      <AuthShell
        side="admin"
        panelTitle="Admin Console"
        panelDescription="Review sellers, keep orders moving and keep Muhrak safe for buyers and sellers."
        highlights={HIGHLIGHTS}
        title="Log In Admin Account"
        description="Enter your email, password and authenticator code."
      >
        <LoginForm />
      </AuthShell>
    </div>
  );
}
