"use client";

import Link from "next/link";
import { useEffect } from "react";
import { outlineAction, solidAction, StatusPage } from "@/components/legal/status-page";

/**
 * A page crashed while rendering. Nothing about the error is shown to the
 * visitor (details stay in the browser console and server logs); they can
 * try again or leave.
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <StatusPage
      code="Something went wrong"
      title="This page could not be shown"
      text="Please try again. If it keeps happening, wait a minute and reload; your data is safe."
      actions={
        <>
          <button type="button" onClick={reset} className={solidAction}>
            Try again
          </button>
          <Link href="/" className={outlineAction}>
            Go to the home page
          </Link>
        </>
      }
    />
  );
}
