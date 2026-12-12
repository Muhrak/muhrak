import { BroadcastIcon, CircleCheckIcon, ClockOffIcon, type IconComponent, ShieldXIcon } from "@/components/icons/status-icons";
import { ImageOff } from "lucide-react";
import Link from "next/link";
import { GARAGE_CONDITION_LABELS, GARAGE_STATUS_LABELS, type GaragePostCard, type GaragePostStatus } from "@/schemas";
import type { BadgeTone } from "@/components/ui/badge";
import { StatusIcon } from "@/components/ui/status-icon";
import { shortAge } from "@/features/rfq/parts";
import { softFocus } from "@/features/storefront/soft";
import { cn } from "@/lib/utils";

/** Pieces of the Garage pages (30 Nov 2026), in the Sellers pages' Muhrak AI style. */

export function quantityText(quantity: number): string {
  return `Qty ${quantity.toLocaleString("en-US")}`;
}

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

/**
 * A post on the board, in the product card's design (developer request, 12 Dec 2026: the same card
 * as the store's products, the same on the buyer and seller Garage): the photo alone in a plain
 * white frame, the details below it, outside the frame.
 * `basePath`: "/garage" on the buyer side, "/sell/garage" on the seller side.
 */
export function PostCardView({ post, showStatus = false, basePath = "/garage" }: { post: GaragePostCard; showStatus?: boolean; basePath?: string }) {
  return (
    <Link href={`${basePath}/${post.id}`} className={cn("group flex h-full flex-col gap-3 rounded-[14px]", softFocus)}>
      <div className="relative aspect-[5/4] overflow-hidden rounded-[14px] border border-black/[0.08] bg-white transition-colors group-hover:border-black/20">
        <PostPhoto src={post.photoUrl} alt={post.partName} className="absolute inset-0 size-full" />
        {post.photoCount > 1 ? (
          <span className="absolute right-2.5 bottom-2.5 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white">{post.photoCount} photos</span>
        ) : null}
        {showStatus ? <StatusChip status={post.status} className="absolute top-2.5 left-2.5" /> : null}
      </div>
      <div className="flex flex-col gap-1 px-0.5">
        <span className="mb-0.5 self-start rounded-full bg-black/[0.055] px-2.5 py-1 text-[12px] leading-none text-ink-secondary">
          {GARAGE_CONDITION_LABELS[post.condition]}
        </span>
        <h3 className="line-clamp-2 text-base leading-snug font-medium break-words text-ink group-hover:underline">{post.partName}</h3>
        {post.fitment ?? post.partNumber ? <p className="line-clamp-2 text-[14px] leading-snug text-ink-tertiary">{post.fitment ?? post.partNumber}</p> : null}
        <p className="text-[14px] text-ink-secondary">
          {quantityText(post.quantity)}
          <span className="text-ink-tertiary"> · {post.deliveryCity}, {post.deliveryCountryName}</span>
        </p>
        <p className="truncate text-[13px] text-ink-tertiary">
          {post.buyerFirstName} · {postedAgo(post.createdAt)}
        </p>
      </div>
    </Link>
  );
}
