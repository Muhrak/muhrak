import type { Metadata } from "next";
import Link from "next/link";
import { outlineAction, solidAction, StatusPage } from "@/components/legal/status-page";

export const metadata: Metadata = { title: "Page not found · Muhrak" };

/** Any address that does not exist (and ids that name nothing). */
export default function NotFound() {
  return (
    <StatusPage
      code="404"
      title="We could not find that page"
      text="The link may be old or mistyped, or the page was moved. Try the home page or search for the part you need."
      actions={
        <>
          <Link href="/" className={solidAction}>
            Go to the home page
          </Link>
          <Link href="/sellers" className={outlineAction}>
            Browse sellers
          </Link>
        </>
      }
    />
  );
}
