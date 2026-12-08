"use client";

import { ArrowUp, BadgeCheck, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { initials } from "./parts";

/**
 * Building blocks of the buyer-side Sellers pages in the Muhrak AI style
 * (developer requests, 18 and 29 Nov 2026): white page, the soft blue glow,
 * the site font (Geist) at the AI page's sizes, grey chips, white rounded
 * cards and the AI page's search box. Buyer blues only.
 */

export const softFocus = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * Hero area with the soft blue light (developer request, 29 Nov 2026: no band
 * with edges; it must melt into the white). One wide, soft oval under the
 * search box and two faint ones at the sides, every gradient ending fully
 * transparent, so nothing has an edge. It reaches 200 px below the hero, so
 * the light fades out behind the next section instead of stopping at a line.
 */
export function SoftHero({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn("relative isolate", className)}>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -bottom-[200px] -z-10 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{
            background: [
              "radial-gradient(60% 42% at 50% 62%, rgba(132,201,232,0.30) 0%, rgba(132,201,232,0.16) 38%, rgba(132,201,232,0.05) 62%, rgba(132,201,232,0) 80%)",
              "radial-gradient(32% 36% at 10% 66%, rgba(132,201,232,0.20) 0%, rgba(132,201,232,0) 72%)",
              "radial-gradient(32% 36% at 90% 62%, rgba(87,127,186,0.18) 0%, rgba(87,127,186,0) 72%)",
            ].join(","),
          }}
        />
      </div>
      {children}
    </section>
  );
}

/** A filter chip, like the Muhrak AI suggestion chips; dark when selected. */
export function Chip({
  active = false,
  count,
  size = "md",
  onClick,
  children,
}: {
  active?: boolean;
  count?: number;
  /** sm: the smaller chip for category and filter rows under the section tabs. */
  size?: "md" | "sm";
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 items-center rounded-full leading-none font-medium whitespace-nowrap transition-colors",
        size === "sm" ? "h-9 gap-1.5 px-3.5 text-[14px]" : "h-10 gap-2 px-4 text-base",
        active ? "bg-ink text-white" : "bg-black/[0.055] text-ink-secondary hover:bg-black/[0.09]",
        softFocus,
      )}
    >
      {children}
      {count !== undefined ? (
        <span className={cn("font-normal", size === "sm" ? "text-[12px]" : "text-[13px]", active ? "text-white/70" : "text-ink-tertiary")}>{count.toLocaleString("en-US")}</span>
      ) : null}
    </button>
  );
}

/**
 * A row of chips that scrolls sideways (8 Dec 2026, developer request: tidy
 * filter rows). No visible scrollbar; when there is more to one side, that
 * edge fades out and a small round arrow scrolls the row (pointer screens;
 * on touch the row is swiped). Keyboard users tab through the chips, which
 * scrolls them into view. Give a label unless the row sits inside a
 * labelled nav.
 */
export function ChipRow({ label, children, className }: { label?: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const start = el.scrollLeft > 2;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    for (const child of Array.from(el.children)) observer.observe(child);
    return () => observer.disconnect();
  }, [measure, children]);

  function scroll(direction: 1 | -1) {
    const el = ref.current;
    if (el) el.scrollBy({ left: direction * Math.max(160, el.clientWidth * 0.7), behavior: "smooth" });
  }

  const mask =
    edges.start && edges.end
      ? "linear-gradient(to right, transparent, #000 48px, #000 calc(100% - 48px), transparent)"
      : edges.start
        ? "linear-gradient(to right, transparent, #000 48px)"
        : edges.end
          ? "linear-gradient(to right, #000 calc(100% - 48px), transparent)"
          : undefined;

  return (
    <div className={cn("relative min-w-0", className)}>
      <div
        ref={ref}
        role={label ? "group" : undefined}
        aria-label={label}
        onScroll={measure}
        style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
        className="-my-1 flex items-center gap-2 overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      {edges.start ? <ScrollArrow side="start" onClick={() => scroll(-1)} /> : null}
      {edges.end ? <ScrollArrow side="end" onClick={() => scroll(1)} /> : null}
    </div>
  );
}

function ScrollArrow({ side, onClick }: { side: "start" | "end"; onClick: () => void }) {
  const Icon = side === "start" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden
      onClick={onClick}
      className={cn(
        "absolute top-1/2 hidden size-8 -translate-y-1/2 items-center justify-center rounded-full bg-white text-ink-secondary shadow-[0_2px_10px_-2px_rgba(10,11,18,0.25),inset_0_0_0_1px_rgba(10,11,18,0.08)] transition-colors hover:text-ink pointer-fine:flex",
        side === "start" ? "left-0" : "right-0",
      )}
    >
      <Icon className="size-4" strokeWidth={2} />
    </button>
  );
}

/** The Muhrak AI search pill: white, rounded, a dark round submit button once there is text. */
export function SearchPill({
  id,
  label,
  placeholder,
  initial,
  maxLength,
  onSearch,
}: {
  id: string;
  label: string;
  placeholder: string;
  initial: string;
  maxLength: number;
  onSearch: (text: string) => void;
}) {
  const [draft, setDraft] = useState(initial);
  function submit(event: FormEvent) {
    event.preventDefault();
    onSearch(draft.trim());
  }
  return (
    // The Muhrak AI search box exactly (29 Nov 2026): 660 x 64, the icon where the AI page has "+",
    // 16 px text, the black send button once something is typed.
    <form
      role="search"
      onSubmit={submit}
      className="mx-auto flex h-16 w-full max-w-[660px] items-center gap-1 rounded-full bg-white px-3 shadow-[0_10px_30px_-12px_rgba(10,11,18,0.18),inset_0_0_0_1px_rgba(10,11,18,0.06)] focus-within:ring-3 focus-within:ring-ring/40"
    >
      <span aria-hidden className="flex size-10 shrink-0 items-center justify-center text-ink-secondary">
        <Search className="size-5" strokeWidth={1.75} />
      </span>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="search"
        value={draft}
        maxLength={maxLength}
        onChange={(event) => setDraft(event.target.value)}
        placeholder={placeholder}
        className="h-full min-w-0 flex-1 bg-transparent px-2 text-base text-ink outline-none placeholder:text-[#8b8d96]"
      />
      {draft.trim() ? (
        <button type="submit" aria-label="Search" className={cn("flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-white hover:opacity-90", softFocus)}>
          <ArrowUp aria-hidden className="size-[18px]" />
        </button>
      ) : null}
    </form>
  );
}

/** White rounded card with a hairline and a soft shadow (Muhrak AI result card). */
export const softCard =
  "rounded-[28px] bg-white shadow-[0_14px_40px_-24px_rgba(10,11,18,0.28),inset_0_0_0_1px_rgba(10,11,18,0.06)]";

/** The seller's logo on a pale tile, or their initials in the serif. */
export function LogoTile({ name, logoUrl, className, initialsClass }: { name: string; logoUrl: string | null; className?: string; initialsClass?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center overflow-hidden bg-[#f3f6fa]", className)}>
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- public logo from storage, sized by CSS
        <img src={logoUrl} alt={`${name} logo`} className="size-full object-contain" />
      ) : (
        <span className={cn("font-ai-serif text-ink-secondary", initialsClass)}>{initials(name)}</span>
      )}
    </span>
  );
}

/**
 * The top of a seller card (developer request, 6 Dec 2026, from a reference):
 * the store cover photo in the card's 3:2 shape, full width, with the logo on
 * a white tab at the bottom left, so a logo of any shape sits on clean white
 * and the cover fills the rest. `photo` replaces the cover image (the seller's
 * framing tool shows the photo being framed there). Without a cover: the
 * older pale tile with the logo in the middle.
 */
export function SellerCover({
  name,
  logoUrl,
  coverUrl,
  photo,
  badge,
  className,
}: {
  name: string;
  logoUrl: string | null;
  coverUrl: string | null;
  photo?: ReactNode;
  badge?: ReactNode;
  className?: string;
}) {
  if (!photo && !coverUrl) {
    return (
      <div className={cn("relative flex aspect-[3/2] items-center justify-center bg-linear-to-b from-[#f5f8fc] to-[#e9f1f9]", className)}>
        {/* Sized by width: a percentage height does not resolve in an aspect-ratio box (the logo's own size took over). */}
        <LogoTile name={name} logoUrl={logoUrl} className="aspect-square w-[34%] rounded-[22px] shadow-sm" initialsClass="text-[32px]" />
        {badge}
      </div>
    );
  }
  return (
    <div className={cn("relative aspect-[3/2] overflow-hidden bg-[#eef2f7]", className)}>
      {photo ?? (
        // eslint-disable-next-line @next/next/no-img-element -- public cover from storage, already 1200 × 800
        <img src={coverUrl!} alt="" className="absolute inset-0 size-full object-cover" />
      )}
      <span className="pointer-events-none absolute bottom-0 left-0 flex h-[28%] max-w-[64%] items-center rounded-tr-[18px] bg-white py-[2.5%] pr-[5%] pl-[4.5%]">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- logo from storage, sized by CSS
          <img src={logoUrl} alt={`${name} logo`} className="h-full w-auto max-w-full object-contain" referrerPolicy="no-referrer" />
        ) : (
          <span className="font-ai-serif text-[26px] leading-none text-ink-secondary">{initials(name)}</span>
        )}
      </span>
      {badge}
    </div>
  );
}

/**
 * Everything inside a directory card: cover with logo, then name, two lines
 * of summary, place and product count. Used by the Sellers directory and by
 * the seller's own preview while framing a cover (the same card, exactly).
 */
export function SellerCardFace({
  name,
  logoUrl,
  coverUrl,
  photo,
  summary,
  place,
  productCount,
  isNew = false,
  verified = true,
}: {
  name: string;
  logoUrl: string | null;
  coverUrl: string | null;
  photo?: ReactNode;
  summary: string;
  place: string;
  productCount: number | null;
  isNew?: boolean;
  /** Every card in the directory is a verified seller, so the blue tick shows (false hides it). */
  verified?: boolean;
}) {
  return (
    <>
      <SellerCover
        name={name}
        logoUrl={logoUrl}
        coverUrl={coverUrl}
        photo={photo}
        badge={isNew ? <span className="absolute top-3 left-3 rounded-full bg-white px-2.5 py-1 text-[11px] font-medium tracking-[0.06em] text-ink">NEW</span> : null}
      />
      <div className="flex flex-1 flex-col gap-1.5 px-5 pt-4 pb-5 font-ai">
        <p className="flex items-center gap-1.5 text-[17px] leading-tight font-medium text-ink">
          <span className="min-w-0 truncate group-hover:underline">{name}</span>
          {verified ? <VerifiedMark className="size-[18px]" /> : null}
        </p>
        {summary ? <p className="line-clamp-2 text-[14px] leading-snug text-ink-tertiary">{summary}</p> : null}
        <p className="mt-auto truncate pt-2 text-[12px] text-[#8b8d96]">
          {[place, productCount === null ? null : `${productCount} ${productCount === 1 ? "product" : "products"}`].filter(Boolean).join(" · ")}
        </p>
      </div>
    </>
  );
}

export function VerifiedMark({ className }: { className?: string }) {
  return <BadgeCheck aria-label="Verified by Muhrak" className={cn("shrink-0 fill-sky-blue text-white", className)} />;
}
