"use client";

import { Globe, ListOrdered, MessageCircle, Phone } from "lucide-react";
import type { ReactNode } from "react";
import { buyerFill } from "@/components/landing/buttons";
import { cn } from "@/lib/utils";
import { softFocus } from "./soft";

/**
 * Contact buttons on a store page (developer request, 11 Dec 2026), in the
 * buyer blue. Manufacturer: Website, Phone, Chat and a filled "How to order".
 * Parts seller (its phone stays private): Website, Chat, How to order. One the company
 * has not added (or chat for a store without a Muhrak account) shows as a
 * greyed, disabled button with a short reason, so the row keeps its shape.
 */
export function ContactButtons({
  website,
  phone,
  canChat,
  onChat,
  onHowToOrder,
  hidePhone = false,
  className,
}: {
  website: string | null;
  phone: string | null;
  canChat: boolean;
  onChat: () => void;
  onHowToOrder?: () => void;
  /** Parts sellers: no Phone button (their phone stays private). */
  hidePhone?: boolean;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Contact"
      className={cn("grid grid-cols-1 gap-2.5", !hidePhone && onHowToOrder ? "min-[480px]:grid-cols-2 lg:grid-cols-4" : "min-[480px]:grid-cols-3", className)}
    >
      {website ? (
        // The API accepts only http(s) websites; nofollow + noopener for an outside link.
        <a href={website} target="_blank" rel="noopener noreferrer nofollow" title={hostOf(website)} className={cn(base, on)}>
          <Globe aria-hidden className={icon} strokeWidth={1.9} />
          Website
        </a>
      ) : (
        <Off icon={<Globe aria-hidden className={icon} strokeWidth={1.9} />} label="Website" reason="No website added" />
      )}
      {hidePhone ? null : phone ? (
        <a href={`tel:${phone}`} className={cn(base, on)}>
          <Phone aria-hidden className={icon} strokeWidth={1.9} />
          <span dir="ltr" className="truncate">
            {displayPhone(phone)}
          </span>
        </a>
      ) : (
        <Off icon={<Phone aria-hidden className={icon} strokeWidth={1.9} />} label="Phone" reason="No phone added" />
      )}
      {canChat ? (
        <button type="button" onClick={onChat} className={cn(base, on)}>
          <MessageCircle aria-hidden className={icon} strokeWidth={1.9} />
          Chat
        </button>
      ) : (
        <Off icon={<MessageCircle aria-hidden className={icon} strokeWidth={1.9} />} label="Chat" reason="Not on Muhrak chat" />
      )}
      {onHowToOrder ? (
        <button type="button" onClick={onHowToOrder} aria-haspopup="dialog" className={cn(base, buyerFill, softFocus)}>
          <ListOrdered aria-hidden className={icon} strokeWidth={1.9} />
          How to order
        </button>
      ) : null}
    </div>
  );
}

const base =
  "inline-flex h-12 min-w-0 items-center justify-center gap-2 rounded-full px-4 text-[15px] leading-none font-medium whitespace-nowrap transition-colors";
const on = cn("border border-[#2c6db3]/35 bg-white text-ink hover:border-[#2c6db3]/70 hover:bg-[#2c6db3]/[0.04] [&_svg]:text-[#2c6db3]", softFocus);
const icon = "size-[18px] shrink-0";

/** A button the company cannot be reached by: greyed, not focusable, the reason on hover and for screen readers. */
function Off({ icon: glyph, label, reason }: { icon: ReactNode; label: string; reason: string }) {
  return (
    <span aria-disabled="true" title={reason} className={cn(base, "cursor-not-allowed border border-dashed border-black/12 bg-black/[0.025] text-ink-placeholder")}>
      {glyph}
      {label}
      <span className="sr-only">: {reason}</span>
    </span>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** "+96891234567" → "+968 9123 4567"; other numbers as saved. */
function displayPhone(phone: string): string {
  const oman = /^\+968(\d{4})(\d{4})$/.exec(phone);
  return oman ? `+968 ${oman[1]} ${oman[2]}` : phone;
}
