import type { Metadata } from "next";
import { NewGaragePostPage } from "@/features/garage/new-post-page";

export const metadata: Metadata = {
  title: "Post a part · Garage · Muhrak",
  description: "Post a photo and the details of a part you could not find, and sellers who have it will reply.",
};

export default function NewGaragePost() {
  return <NewGaragePostPage />;
}
