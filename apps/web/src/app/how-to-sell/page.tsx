import type { Metadata } from "next";
import { HowToSellPage } from "@/components/landing/seller-info-pages";

export const metadata: Metadata = {
  title: "How to sell · Muhrak",
  description: "How selling on Muhrak works: get verified, list your parts, answer quote requests and deliver with cash on delivery.",
};

export default function Page() {
  return <HowToSellPage />;
}
