import type { Metadata } from "next";
import { Gloock } from "next/font/google";
import { Suspense } from "react";
import { MuhrakAiPage } from "@/features/ai/muhrak-ai-page";

export const metadata: Metadata = {
  title: "Muhrak AI · Find a part with a photo",
  description: "Upload a photo of the part. Muhrak AI identifies it and shows you verified sellers in Oman who can supply it.",
};

/** The serif of the question on the start screen (developer's reference "muhrak ai theme", 7 Dec 2026); loaded on this page only. */
const questionSerif = Gloock({ weight: "400", subsets: ["latin"], display: "swap", variable: "--font-ai-question" });

export default function Page() {
  return (
    <div className={`${questionSerif.variable} contents`}>
      <Suspense fallback={null}>
        <MuhrakAiPage />
      </Suspense>
    </div>
  );
}
