import type { Metadata } from "next";
import { Suspense } from "react";
import { GarageBoard } from "@/features/garage/garage-board";

export const metadata: Metadata = {
  title: "Garage · Muhrak",
  description: "Parts buyers are looking for. Can’t find a part on Muhrak? Post it in the Garage and sellers who have it will reply.",
};

export default function GaragePage() {
  return (
    <Suspense fallback={null}>
      <GarageBoard />
    </Suspense>
  );
}
