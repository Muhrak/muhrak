"use client";

import { ArrowUp, BadgeCheck, Search } from "lucide-react";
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

export function VerifiedMark({ className }: { className?: string }) {
  return <BadgeCheck aria-label="Verified by Muhrak" className={cn("shrink-0 fill-sky-blue text-white", className)} />;
}
