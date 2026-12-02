import type { Metadata } from "next";
import { AiPage } from "@/features/admin/ai/ai-page";

export const metadata: Metadata = { title: "Muhrak AI · Muhrak Admin Console" };

export default function AdminAiPage() {
  return <AiPage />;
}
