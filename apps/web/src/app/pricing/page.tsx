import type { Metadata } from "next";
import { PricingPage } from "@/components/landing/seller-info-pages";

export const metadata: Metadata = {
  title: "Pricing · Muhrak",
  description: "Selling on Muhrak is free: no sign-up fee, no listing fee and no commission on orders.",
};

export default function Page() {
  return <PricingPage />;
}
