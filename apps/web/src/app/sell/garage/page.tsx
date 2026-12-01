import type { Metadata } from "next";
import { SellerGarageBoard } from "@/features/garage/seller-garage-board";

export const metadata: Metadata = {
  title: "Garage for sellers · Muhrak",
  description: "Parts buyers are looking for on Muhrak. Have one? Reply and send your quote.",
};

export default function SellerGaragePage() {
  return <SellerGarageBoard />;
}
