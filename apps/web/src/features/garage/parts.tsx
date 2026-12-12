"use client";

import { BroadcastIcon, CircleCheckIcon, ClockOffIcon, type IconComponent, ShieldXIcon } from "@/components/icons/status-icons";
import { CalendarClock, Eye, ImageOff, Images, MessageCircle, Package, Recycle, Share2, Shuffle, Sparkles, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { GARAGE_CONDITION_LABELS, GARAGE_STATUS_LABELS, RFQ_NEEDED_BY_LABELS, type GarageCondition, type GaragePostCard, type GaragePostStatus } from "@/schemas";
import type { BadgeTone } from "@/components/ui/badge";
import { StatusIcon } from "@/components/ui/status-icon";
import { useToast } from "@/components/ui/toast";
import { shortAge } from "@/features/rfq/parts";
import { softFocus } from "@/features/storefront/soft";
import { cn } from "@/lib/utils";

/** Pieces of the Garage pages (30 Nov 2026), in the Sellers pages' Muhrak AI style. */

/** "Posted 2 h ago" style age. */
export function postedAgo(iso: string, now = Date.now()): string {
  const age = shortAge(iso, now);
  if (age === "now") return "just now";
  if (/^\d+m$/.test(age)) return `${age.slice(0, -1)} min ago`;
  if (/^\d+h$/.test(age)) return `${age.slice(0, -1)} h ago`;
  if (age === "Yesterday") return "yesterday";
  if (/days$/.test(age)) return `${age} ago`;
  return age;
}

/** Whole days (at least 1) until an open post expires. */
export function daysLeft(expiresAt: string, now = Date.now()): number {
  return Math.max(1, Math.ceil((new Date(expiresAt).getTime() - now) / 86_400_000));
}

/**
 * A post's status (2 Dec 2026): on the buyer's Garage the icon, with the
 * words on hover (also on the post itself: no stamp outside orders and RFQs).
 */
const STATUS_TONES: Record<GaragePostStatus, BadgeTone> = { open: "success", closed: "muted", expired: "muted", removed: "danger" };
export const GARAGE_STATUS_ICONS: Record<GaragePostStatus, IconComponent> = { open: BroadcastIcon, closed: CircleCheckIcon, expired: ClockOffIcon, removed: ShieldXIcon };

export function StatusChip({ status, onPhoto = true, className }: { status: GaragePostStatus; onPhoto?: boolean; className?: string }) {
  // No rubber stamp here (developer rule, 7 Dec 2026: stamps only for orders and Inquiries & RFQs). On a card's photo
  // the glass ring; on the post page (`onPhoto={false}`) the plain icon.
  return <StatusIcon status={{ label: GARAGE_STATUS_LABELS[status], tone: STATUS_TONES[status], icon: GARAGE_STATUS_ICONS[status] }} tip="right" glass={onPhoto} className={className} />;
}

/** The buyer's photo of the part, cover-fitted in a pale frame (a short-lived private link). */
export function PostPhoto({ src, alt, className }: { src: string | null; alt: string; className?: string }) {
  return (
    <span className={cn("flex items-center justify-center overflow-hidden bg-linear-to-b from-[#f5f8fc] to-[#e9f1f9]", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- private photo through a short-lived link, sized by CSS
        <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" />
      ) : (
        <ImageOff aria-hidden className="size-7 text-ink-placeholder" strokeWidth={1.5} />
      )}
    </span>
  );
}

/** One fact with its icon and the words on hover and for screen readers (developer rule: icons, not label pills). */
function Fact({ icon: Icon, text, tip }: { icon: LucideIcon; text: string; tip: string }) {
  return (
    <span title={tip} className="inline-flex items-center gap-1.5 text-[13px] text-ink-secondary">
      <Icon aria-hidden className="size-4 shrink-0 text-ink-tertiary" strokeWidth={1.8} />
      <span className="sr-only">{tip}: </span>
      {text}
    </span>
  );
}

const CONDITION_ICONS: Record<GarageCondition, LucideIcon> = { any: Shuffle, new: Sparkles, used: Recycle };
const CONDITION_SHORT: Record<GarageCondition, string> = { any: "New or used", new: "New", used: "Used" };

/** Quantity, condition and when it is needed, as icons. */
export function PostFacts({ post, className }: { post: GaragePostCard; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1.5", className)}>
      <Fact icon={Package} text={post.quantity.toLocaleString("en-US")} tip={post.quantity === 1 ? "1 piece" : `${post.quantity.toLocaleString("en-US")} pieces`} />
      <Fact icon={CONDITION_ICONS[post.condition]} text={CONDITION_SHORT[post.condition]} tip={GARAGE_CONDITION_LABELS[post.condition]} />
      <Fact icon={CalendarClock} text={RFQ_NEEDED_BY_LABELS[post.neededBy]} tip="Needed" />
    </div>
  );
}

const statPill = "inline-flex h-9 items-center gap-1.5 rounded-full bg-black/[0.05] px-3.5 text-[13px] font-medium text-ink-secondary";

function count(n: number, one: string, many: string): string {
  return n === 1 ? `1 ${one}` : `${n.toLocaleString("en-US")} ${many}`;
}

/**
 * The post's activity as icon pills (12 Dec 2026): sellers who viewed it,
 * sellers who replied through Muhrak messages, its photos, and Share. Counts
 * only, never who. `link`: the post's own address, for Share.
 */
export function PostStats({ post, link, className }: { post: GaragePostCard; link: string; className?: string }) {
  const views = count(post.sellerViewCount, "seller viewed this", "sellers viewed this");
  const replies = count(post.replyCount, "seller replied in Messages", "sellers replied in Messages");
  return (
    <div className={cn("relative z-10 flex flex-wrap items-center gap-2", className)}>
      <span title={views} className={statPill}>
        <Eye aria-hidden className="size-4" strokeWidth={1.9} />
        <span aria-hidden>{post.sellerViewCount.toLocaleString("en-US")}</span>
        <span className="sr-only">{views}</span>
      </span>
      <span title={replies} className={statPill}>
        <MessageCircle aria-hidden className="size-4" strokeWidth={1.9} />
        <span aria-hidden>{post.replyCount.toLocaleString("en-US")}</span>
        <span className="sr-only">{replies}</span>
      </span>
      {post.photoCount > 0 ? (
        <span title={count(post.photoCount, "photo", "photos")} className={statPill}>
          <Images aria-hidden className="size-4" strokeWidth={1.9} />
          <span aria-hidden>{post.photoCount}</span>
          <span className="sr-only">{count(post.photoCount, "photo", "photos")}</span>
        </span>
      ) : null}
      <ShareButton link={link} title={post.partName} />
    </div>
  );
}

/** Share: the phone's share sheet where there is one, otherwise the link is copied. */
function ShareButton({ link, title }: { link: string; title: string }) {
  const toast = useToast();
  async function share() {
    const url = new URL(link, window.location.origin).toString();
    try {
      if (navigator.share) {
        await navigator.share({ title: `${title} · Muhrak Garage`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch (error) {
      if ((error as Error).name !== "AbortError") toast.error("Could not share the link");
    }
  }
  return (
    <button type="button" onClick={() => void share()} className={cn(statPill, "transition-colors hover:bg-black/[0.09] hover:text-ink", softFocus)}>
      <Share2 aria-hidden className="size-4" strokeWidth={1.9} />
      Share
    </button>
  );
}

/**
 * A post on the board as a feed post (developer request, 12 Dec 2026: a forum
 * post, not a product card; the same on the buyer and seller Garage): who and
 * where on top, the part, its facts as icons, the photo, then the activity
 * pills. The whole post opens it (one link stretched over the card; Share
 * sits above it). `basePath`: "/garage" (buyer) or "/sell/garage" (seller).
 */
export function PostCardView({ post, showStatus = false, basePath = "/garage" }: { post: GaragePostCard; showStatus?: boolean; basePath?: string }) {
  const href = `${basePath}/${post.id}`;
  return (
    <article className="group relative flex flex-col gap-3 rounded-[20px] px-4 py-4 transition-colors hover:bg-black/[0.025] sm:px-5">
      <header className="flex items-center gap-2.5 text-[13px] text-ink-tertiary">
        <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#2c6db3]/10 text-[13px] font-semibold text-[#2c6db3]">
          {post.buyerFirstName.slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 truncate">
          <span className="font-medium text-ink">{post.buyerFirstName}</span>
          <span> · {post.deliveryCity}, {post.deliveryCountryName}</span>
          <span> · {postedAgo(post.createdAt)}</span>
        </span>
        {showStatus ? <StatusChip status={post.status} onPhoto={false} className="relative z-10 ml-auto" /> : null}
      </header>

      {post.caption ? <p className="text-[17px] leading-snug break-words text-ink">{post.caption}</p> : null}

      {post.photoUrl ? (
        <PostPhoto src={post.photoUrl} alt={post.partName} className="aspect-[16/10] w-full rounded-[16px] border border-black/[0.06]" />
      ) : null}

      {/* The part itself under the photo (developer request, 12 Dec 2026). */}
      <div className="flex flex-col gap-1">
        <h3 className="text-[17px] leading-snug font-medium break-words text-ink">
          <Link href={href} className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-[20px] focus-visible:after:ring-3 focus-visible:after:ring-ring/50 group-hover:underline">
            {post.partName}
          </Link>
        </h3>
        {post.fitment || post.partNumber ? (
          <p className="text-[14px] text-ink-tertiary">{[post.fitment, post.partNumber].filter(Boolean).join(" · ")}</p>
        ) : null}
      </div>

      <PostFacts post={post} />

      <PostStats post={post} link={href} />
    </article>
  );
}
