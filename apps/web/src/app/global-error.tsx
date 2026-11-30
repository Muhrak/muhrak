"use client";

import { useEffect } from "react";
import "./globals.css";

/**
 * The root layout itself failed (rare): this replaces the whole document,
 * so it brings its own <html> and <body> and depends on nothing else.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", background: "#fff", color: "#0a0b12" }}>
        <main style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "64px 16px", textAlign: "center" }}>
          <p style={{ fontSize: 13, letterSpacing: "0.08em", textTransform: "uppercase", color: "#8e8e96", margin: 0 }}>Something went wrong</p>
          <h1 style={{ fontSize: 34, fontWeight: 500, letterSpacing: "-0.03em", margin: "12px 0 0" }}>Muhrak could not load</h1>
          <p style={{ fontSize: 16, lineHeight: 1.55, color: "#6b6b73", maxWidth: 440, margin: "16px 0 0" }}>Please try again in a moment. Your data is safe.</p>
          <div style={{ display: "flex", gap: 12, marginTop: 36, flexWrap: "wrap", justifyContent: "center" }}>
            <button type="button" onClick={reset} style={{ height: 48, padding: "0 28px", borderRadius: 999, border: 0, background: "#0c0c0d", color: "#fff", fontSize: 15, fontWeight: 600, cursor: "pointer" }}>
              Try again
            </button>
            {/* A full reload on purpose: the app itself failed to start. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ height: 48, padding: "0 28px", borderRadius: 999, border: "1.5px solid #0c0c0d", color: "#0a0b12", fontSize: 15, fontWeight: 600, display: "flex", alignItems: "center", textDecoration: "none" }}>
              Go to the home page
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
