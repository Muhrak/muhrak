"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import type { PublicSeller } from "@/schemas";
import { buyerFill } from "@/components/landing/buttons";
import { useBackdropClose } from "@/components/ui/use-backdrop-close";
import { cn } from "@/lib/utils";
import { softFocus } from "./soft";

/**
 * "How to order" on a store page (developer request, 11 Dec 2026), in plain
 * words. Parts seller: the buying steps (Request quote, quotation, Place
 * order, cash on delivery), then "See products". Manufacturer (it takes no
 * orders on Muhrak): two ways, contact them directly for bulk orders, or buy
 * their parts through Muhrak from the sellers who stock them.
 */
export function HowToOrderDialog({ seller, onClose, onProducts }: { seller: PublicSeller; onClose: () => void; onProducts: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdrop = useBackdropClose(ref);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function close(then?: () => void) {
    ref.current?.close();
    then?.();
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      {...backdrop}
      className="m-auto max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] max-w-[500px] overflow-y-auto rounded-[24px] border border-black/8 bg-white p-0 font-ai text-ink shadow-[0_30px_80px_rgba(10,11,18,0.18)] backdrop:bg-[rgba(10,11,18,0.45)]"
    >
      <div className="flex flex-col gap-6 p-6 sm:p-7">
        <div className="flex items-start gap-3">
          <h2 id={`${id}-title`} className="flex-1 font-ai-serif text-[24px] leading-tight">
            How to order
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={() => close()}
            className={cn("-mt-1 -mr-2 flex size-9 items-center justify-center rounded-full text-ink-tertiary hover:bg-black/[0.05]", softFocus)}
          >
            <X aria-hidden className="size-[18px]" />
          </button>
        </div>
        {seller.isManufacturer ? <ManufacturerWays seller={seller} close={close} onProducts={onProducts} /> : <SellerSteps seller={seller} close={close} onProducts={onProducts} />}
      </div>
    </dialog>
  );
}

type Body = { seller: PublicSeller; close: (then?: () => void) => void; onProducts: () => void };

function SellerSteps({ seller, close, onProducts }: Body) {
  const name = seller.companyName;
  const steps = [
    { title: "Find the part", body: `Open one of ${name}'s products and press Request quote. Not sure of the part? Upload a photo in Muhrak AI.` },
    { title: "Get a quotation", body: `${name} sends you a price and delivery time. Ask anything in the chat.` },
    { title: "Place the order", body: "Check the quotation and your delivery address, then press Place order." },
    { title: "Pay on delivery", body: `You pay ${name} in cash when the parts arrive. Track the order in your account.` },
  ];
  return (
    <>
      <ol className="flex flex-col gap-5">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-4">
            <StepNumber value={index + 1} />
            <div className="flex min-w-0 flex-col gap-1 pt-1">
              <h3 className="text-base leading-snug font-medium text-ink">{step.title}</h3>
              <p className="text-[14px] leading-relaxed text-ink-tertiary">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <button type="button" onClick={() => close(onProducts)} className={cn(primary, buyerFill, softFocus)}>
        See products
      </button>
    </>
  );
}

function ManufacturerWays({ seller, close, onProducts }: Body) {
  const name = seller.companyName;
  const canChat = seller.canChat && seller.productCount > 0;
  // Only the ways this manufacturer really offers (what it has added).
  const ways = [seller.website ? "their website" : null, seller.phone ? "phone" : null, canChat ? "chat on Muhrak" : null].filter((way): way is string => way !== null);
  const reach = ways.length > 1 ? `${ways.slice(0, -1).join(", ")} or ${ways.at(-1)}` : ways[0];
  return (
    <>
      <p className="-mt-2 text-[14px] leading-relaxed text-ink-tertiary">
        {name} is a manufacturer. There are two ways to get their parts.
      </p>
      <ol className="flex flex-col gap-3">
        <li className="flex flex-col gap-3 rounded-[18px] border border-black/8 p-4 sm:p-5">
          <div className="flex gap-4">
            <StepNumber value={1} />
            <div className="flex min-w-0 flex-col gap-1 pt-1">
              <h3 className="text-base leading-snug font-medium text-ink">Contact {name} directly</h3>
              <p className="text-[14px] leading-relaxed text-ink-tertiary">
                Best for bulk orders, prices, delivery terms or a meeting.{" "}
                {reach ? `Reach them by ${reach}${canChat ? ": for chat, open a product and press Send inquiry" : ""}.` : "They have not added a way to reach them yet."}{" "}
                You agree the order and payment with them.
              </p>
            </div>
          </div>
          {canChat ? (
            <button type="button" onClick={() => close(onProducts)} className={cn(secondary, softFocus)}>
              Send an inquiry
            </button>
          ) : null}
        </li>
        <li className="flex flex-col gap-3 rounded-[18px] border border-black/8 p-4 sm:p-5">
          <div className="flex gap-4">
            <StepNumber value={2} />
            <div className="flex min-w-0 flex-col gap-1 pt-1">
              <h3 className="text-base leading-snug font-medium text-ink">Buy through Muhrak</h3>
              <p className="text-[14px] leading-relaxed text-ink-tertiary">
                When sellers on Muhrak stock {name} parts, find one, press Request quote and place the order. You pay the seller in cash on delivery.
              </p>
            </div>
          </div>
          <Link href={`/sellers?${new URLSearchParams({ q: name.slice(0, 60) })}`} onClick={() => close()} className={cn(primary, buyerFill, softFocus)}>
            Find sellers
          </Link>
        </li>
      </ol>
    </>
  );
}

const primary = "inline-flex h-12 items-center justify-center rounded-full px-6 text-[15px] font-medium";
const secondary = "inline-flex h-11 items-center justify-center rounded-full border border-[#2c6db3]/35 bg-white px-5 text-[15px] font-medium text-ink hover:border-[#2c6db3]/70 hover:bg-[#2c6db3]/[0.04]";

function StepNumber({ value }: { value: number }) {
  return (
    <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#2c6db3]/[0.09] text-[14px] font-medium text-[#2c6db3]">
      {value}
    </span>
  );
}
