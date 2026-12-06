"use client";

import { ArrowUp, BadgeCheck, Search, X } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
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
  onClick,
  children,
}: {
  active?: boolean;
  count?: number;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-base leading-none font-medium whitespace-nowrap transition-colors",
        active ? "bg-ink text-white" : "bg-black/[0.055] text-ink-secondary hover:bg-black/[0.09]",
        softFocus,
      )}
    >
      {children}
      {count !== undefined ? <span className={cn("text-[13px] font-normal", active ? "text-white/70" : "text-ink-tertiary")}>{count.toLocaleString("en-US")}</span> : null}
    </button>
  );
}

/**
 * The compact search box for the site nav (Sellers page only, developer
 * request, 6 Dec 2026): a 40 px pill with the search icon, Enter searches,
 * the clear button empties it and shows all sellers again.
 */
export function NavSearch({
  id,
  label,
  placeholder,
  initial,
  maxLength,
  onSearch,
  className,
}: {
  id: string;
  label: string;
  placeholder: string;
  initial: string;
  maxLength: number;
  onSearch: (text: string) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState(initial);
  function submit(event: FormEvent) {
    event.preventDefault();
    onSearch(draft.trim());
  }
  return (
    <form
      role="search"
      onSubmit={submit}
      className={cn(
        "flex h-10 w-[280px] items-center gap-1 rounded-full bg-white pr-1.5 pl-3.5 shadow-[0_6px_18px_-10px_rgba(10,11,18,0.2),inset_0_0_0_1px_rgba(10,11,18,0.08)] focus-within:ring-3 focus-within:ring-ring/40",
        className,
      )}
    >
      <Search aria-hidden className="size-4 shrink-0 text-ink-secondary" strokeWidth={1.75} />
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="search"
        enterKeyHint="search"
        value={draft}
        maxLength={maxLength}
        onChange={(event) => setDraft(event.target.value)}
        placeholder={placeholder}
        className="h-full min-w-0 flex-1 bg-transparent px-1.5 text-sm text-ink outline-none placeholder:text-[#8b8d96] [&::-webkit-search-cancel-button]:hidden"
      />
      {draft ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            setDraft("");
            onSearch("");
          }}
          className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-ink-tertiary hover:bg-black/5 hover:text-ink", softFocus)}
        >
          <X aria-hidden className="size-3.5" strokeWidth={2} />
        </button>
      ) : null}
    </form>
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
  /** Sample cards (UI only) are not verified sellers, so no blue tick. */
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
