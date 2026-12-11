"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { buyerFill } from "@/components/landing/buttons";
import { useBackdropClose } from "@/components/ui/use-backdrop-close";
import { cn } from "@/lib/utils";
import { softFocus } from "./soft";

/**
 * "How to order" on a parts seller's store page (developer request, 11 Dec
 * 2026): the buying steps in plain words, then a button to the seller's
 * products. Cash on delivery, no online payment (launch rules).
 */
export function HowToOrderDialog({ sellerName, onClose, onProducts }: { sellerName: string; onClose: () => void; onProducts: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdrop = useBackdropClose(ref);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const steps = [
    { title: "Find the part", body: `Open one of ${sellerName}'s products and press Request quote. Not sure of the part? Upload a photo in Muhrak AI.` },
    { title: "Get a quotation", body: `${sellerName} sends you a price and delivery time. Ask anything in the chat.` },
    { title: "Place the order", body: "Check the quotation and your delivery address, then press Place order." },
    { title: "Pay on delivery", body: `You pay ${sellerName} in cash when the parts arrive. Track the order in your account.` },
  ];

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      {...backdrop}
      className="m-auto max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] max-w-[480px] overflow-y-auto rounded-[24px] border border-black/8 bg-white p-0 font-ai text-ink shadow-[0_30px_80px_rgba(10,11,18,0.18)] backdrop:bg-[rgba(10,11,18,0.45)]"
    >
      <div className="flex flex-col gap-6 p-6 sm:p-7">
        <div className="flex items-start gap-3">
          <h2 id={`${id}-title`} className="flex-1 font-ai-serif text-[24px] leading-tight">
            How to order
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={() => ref.current?.close()}
            className={cn("-mt-1 -mr-2 flex size-9 items-center justify-center rounded-full text-ink-tertiary hover:bg-black/[0.05]", softFocus)}
          >
            <X aria-hidden className="size-[18px]" />
          </button>
        </div>
        <ol className="flex flex-col gap-5">
          {steps.map((step, index) => (
            <li key={step.title} className="flex gap-4">
              <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#2c6db3]/[0.09] text-[14px] font-medium text-[#2c6db3]">
                {index + 1}
              </span>
              <div className="flex min-w-0 flex-col gap-1 pt-1">
                <h3 className="text-base leading-snug font-medium text-ink">{step.title}</h3>
                <p className="text-[14px] leading-relaxed text-ink-tertiary">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={() => {
            ref.current?.close();
            onProducts();
          }}
          className={cn("inline-flex h-12 items-center justify-center rounded-full px-6 text-[15px] font-medium", buyerFill, softFocus)}
        >
          See products
        </button>
      </div>
    </dialog>
  );
}
