"use client";

import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, ImageOff } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { softFocus } from "./soft";

/**
 * The detail page layout shared by a seller's product page and a Garage post
 * (developer request, 1 Dec 2026, after the "product detail page" reference
 * in refs/muhrak ai). Only what Muhrak needs from it: a large photo on a
 * plain light stage with small round photo switches, and on the right a big
 * name, one key line (price or what is wanted), ONE main action, a short
 * description and quiet two-column fact lists (grey label, value), no
 * boxes. Anything shown below spans the page ("More from this seller").
 */

export function DetailPage({
  back,
  gallery,
  children,
  below,
}: {
  back: { href: string; label: string };
  gallery: ReactNode;
  children: ReactNode;
  below?: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-[1160px] px-4 pt-4 pb-24 font-ai sm:px-8 sm:pt-6 lg:pb-[120px]">
      <Link href={back.href} className={cn("inline-flex items-center gap-1.5 rounded-sm text-sm text-ink-tertiary hover:text-ink", softFocus)}>
        <ArrowLeft aria-hidden className="size-4" />
        {back.label}
      </Link>
      {/* 6 Dec 2026 (developer request): a smaller photo (at most 460 px) and its top level with the text beside it;
          the two columns sit centred together. The photo stays in place (no sticky). */}
      <div className="mt-6 grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,460px)_minmax(0,500px)] lg:justify-center lg:gap-16">
        <div className="mx-auto w-full max-w-[460px] min-w-0">{gallery}</div>
        <div className="flex min-w-0 flex-col gap-10">{children}</div>
      </div>
      {below}
    </div>
  );
}

/** Eyebrow, the big name, an optional line under it, then the key line (price, or what a buyer wants). */
export function DetailHeading({ eyebrow, title, meta, keyLine }: { eyebrow?: ReactNode; title: string; meta?: ReactNode; keyLine?: ReactNode }) {
  return (
    <div className="flex flex-col">
      {eyebrow ? <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-tertiary">{eyebrow}</div> : null}
      <h1 className={cn("text-[32px] leading-[1.08] tracking-[-0.03em] break-words text-ink sm:text-[42px]", eyebrow && "mt-3")}>{title}</h1>
      {meta ? <div className="mt-2 text-sm text-ink-tertiary">{meta}</div> : null}
      {keyLine ? <div className="mt-5 text-[22px] leading-tight tracking-[-0.01em] text-ink">{keyLine}</div> : null}
    </div>
  );
}

/** The page's one main action: a dark pill with an arrow. */
export const detailActionClass = cn(
  "inline-flex h-12 items-center justify-center gap-3 self-start rounded-full bg-ink px-7 text-[15px] font-medium text-white transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-60",
  softFocus,
);

export function ActionArrow() {
  return <ArrowRight aria-hidden className="size-4" />;
}

export function DetailText({ children }: { children: string }) {
  return <p className="text-[15px] leading-[1.7] whitespace-pre-line break-words text-ink-secondary">{children}</p>;
}

/** A titled list of facts: grey label on the left, value on the right, no lines or boxes. */
export function FactList({ title, rows }: { title: string; rows: { label: string; value: ReactNode }[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[15px] font-medium text-ink">{title}</h2>
      <dl className="flex flex-col">
        {rows.map((row) => (
          <div key={row.label} className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-6 py-[7px] text-[14px] leading-[1.45] sm:grid-cols-[150px_minmax(0,1fr)]">
            <dt className="text-ink-tertiary">{row.label}</dt>
            <dd className="break-words text-ink">{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * The photos: one large on a light stage, small round thumbnails to switch
 * and arrows when there are several. `fit="product"` leaves air around a
 * cleaned product shot; `fit="photo"` shows a buyer's own photo whole.
 */
export function DetailGallery({
  name,
  urls,
  fit,
  privateLinks = false,
  stage = "white",
}: {
  name: string;
  urls: string[];
  fit: "product" | "photo";
  privateLinks?: boolean;
  /** The photo's background: white by default (developer request, 6 Dec 2026); "canvas" for the light grey. */
  stage?: "canvas" | "white";
}) {
  const [index, setIndex] = useState(0);
  const count = urls.length;
  const shown = Math.min(index, Math.max(count - 1, 0));
  const current = urls[shown];
  const step = (delta: number) => setIndex((value) => (value + delta + count) % count);
  // Product shots are cleaned photos on white: multiply blends that white into the stage, so the part sits on it.
  const imageClass = fit === "product" ? "absolute inset-[10%] size-[80%] object-contain mix-blend-multiply" : "absolute inset-0 size-full object-contain";

  return (
    <div className="flex flex-col gap-4">
      <div className={cn("relative aspect-square overflow-hidden rounded-[32px]", stage === "white" ? "bg-white shadow-[inset_0_0_0_1px_rgba(10,11,18,0.06)]" : "bg-canvas")}>
        {current ? (
          // eslint-disable-next-line @next/next/no-img-element -- storage photo (public, or a short-lived private link), sized by CSS
          <img
            src={current}
            alt={count > 1 ? `${name}, photo ${shown + 1} of ${count}` : name}
            referrerPolicy={privateLinks ? "no-referrer" : undefined}
            className={imageClass}
          />
        ) : (
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-ink-placeholder">
            <ImageOff aria-hidden className="size-7" strokeWidth={1.5} />
            No photo yet
          </span>
        )}
        {count > 1 ? (
          <div className="absolute right-4 bottom-4 flex gap-2">
            <button type="button" aria-label="Previous photo" onClick={() => step(-1)} className={roundButton}>
              <ChevronLeft aria-hidden className="size-5" />
            </button>
            <button type="button" aria-label="Next photo" onClick={() => step(1)} className={roundButton}>
              <ChevronRight aria-hidden className="size-5" />
            </button>
          </div>
        ) : null}
      </div>
      {count > 1 ? (
        <ul className="flex flex-wrap gap-2.5">
          {urls.map((url, i) => (
            <li key={`${i}-${url}`}>
              <button
                type="button"
                aria-label={`Show photo ${i + 1}`}
                aria-pressed={i === shown}
                onClick={() => setIndex(i)}
                className={cn(
                  "relative block size-12 overflow-hidden rounded-full bg-canvas transition-shadow",
                  i === shown ? "ring-2 ring-ink ring-offset-2" : "ring-1 ring-black/10 hover:ring-black/30",
                  softFocus,
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- storage photo, sized by CSS */}
                <img src={url} alt="" referrerPolicy={privateLinks ? "no-referrer" : undefined} className={cn("absolute size-full", fit === "product" ? "object-contain p-1.5 mix-blend-multiply" : "object-cover")} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const roundButton = cn("flex size-10 items-center justify-center rounded-full bg-white text-ink shadow-[0_6px_18px_-8px_rgba(10,11,18,0.35)] hover:bg-white/90", softFocus);
