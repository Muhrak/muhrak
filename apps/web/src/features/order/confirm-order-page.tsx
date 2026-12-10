"use client";

import { Banknote, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { formatMoney, ORDER_LIMITS, type Quote } from "@/schemas";
import { useQuote } from "@/features/quotation/api";
import { focusRing } from "@/features/seller/parts";
import { WorkspacePanel } from "@/components/layout/workspace";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useCreateOrder } from "./api";
import { AddressPicker } from "@/features/account/addresses";
import { useAddresses } from "@/features/account/api";

/**
 * Confirm order: the buyer checks the quotation and says where to deliver.
 * Cash on delivery (Day 13, the launch method): placing the order needs no
 * payment; the seller confirms it within 48 hours and the buyer pays the
 * seller in cash when the parts arrive. Online payment is phase 2.
 *
 * The amounts shown are the quotation's; the server copies them again when
 * the order is made, so nothing typed here can change a price. City and
 * country are the quotation's (its shipping was priced for them). The
 * delivery address is one of the buyer's saved addresses (10 Dec 2026): the
 * page sends its id and the server copies the address into the order.
 */

export function ConfirmOrderPage() {
  const params = useSearchParams();
  const quoteId = params.get("quote") ?? "";
  const quote = useQuote("buyer", quoteId);

  return (
    <WorkspacePanel side="buyer" title="Confirm order" description="Check the quotation and where to deliver. You pay in cash on delivery.">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!quoteId ? (
          <Missing />
        ) : quote.isPending ? (
          <Spinner label="Loading the quotation" className="h-full min-h-[240px]" />
        ) : !quote.data ? (
          <Missing />
        ) : quote.data.status !== "active" ? (
          <NotOrderable quote={quote.data} />
        ) : (
          <ConfirmForm quote={quote.data} />
        )}
      </div>
    </WorkspacePanel>
  );
}

function Missing() {
  return (
    <div className="flex flex-col items-center gap-3 p-10 text-center">
      <p className="text-[15px] text-text-muted">This quotation could not be found.</p>
      <Link href="/buyer/requests" className={cn("text-sm font-medium text-text-strong underline", focusRing)}>
        Back to Inquiries & RFQs
      </Link>
    </div>
  );
}

function NotOrderable({ quote }: { quote: Quote }) {
  const message =
    quote.status === "accepted"
      ? "You already confirmed this quotation."
      : quote.status === "superseded"
        ? "The seller sent a newer quotation. Confirm the newest one instead."
        : quote.status === "withdrawn"
          ? "The seller withdrew this quotation. Ask for a new one in chat."
          : "This quotation has expired. Ask the seller in chat for a new one.";
  return (
    <div className="flex flex-col items-center gap-3 p-10 text-center">
      <p className="text-[15px] text-text-body">{message}</p>
      <Link
        href={quote.status === "accepted" ? "/buyer/orders" : `/buyer/requests?id=${encodeURIComponent(quote.rfqId)}`}
        className={cn("rounded-full border border-line px-4 py-2 text-sm font-medium text-text-strong hover:bg-black/4", focusRing)}
      >
        {quote.status === "accepted" ? "Go to Orders" : "Back to the request"}
      </Link>
    </div>
  );
}

function ConfirmForm({ quote }: { quote: Quote }) {
  const router = useRouter();
  const toast = useToast();
  const addresses = useAddresses();
  const create = useCreateOrder();
  // Made when the page opens: confirming twice (double click, retry) returns the same order.
  const [orderKey] = useState(() => crypto.randomUUID());
  const [placing, setPlacing] = useState(false);
  // The buyer's pick (10 Dec 2026); until they pick, the default address (listed first).
  const [picked, setPicked] = useState<string | null>(null);
  const [problem, setProblem] = useState<"missing" | "unverified" | null>(null);
  const items = addresses.data?.items ?? [];
  const addressId = picked && items.some((item) => item.id === picked) ? picked : (items[0]?.id ?? null);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!addressId) {
      setProblem("missing");
      return;
    }
    // The server refuses it too; this only saves a round trip.
    if (addresses.data?.verificationRequired && !items.find((item) => item.id === addressId)?.phoneVerified) {
      setProblem("unverified");
      return;
    }
    setPlacing(true);
    try {
      const order = await create.mutateAsync({ quotationId: quote.id, orderKey, addressId, paymentMethod: "cash_on_delivery" });
      toast.success(`Order ${order.reference} placed. ${quote.seller.companyName} will confirm it.`);
      router.replace(`/buyer/orders?id=${encodeURIComponent(order.id)}`);
    } catch (error) {
      setPlacing(false);
      toast.error(error instanceof ApiError ? error.message : "The order could not be placed. Please try again.");
    }
  };

  const busy = placing;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[1fr_minmax(320px,400px)] lg:items-start">
      <section aria-label="Deliver to" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-[17px] font-medium text-text-strong">Deliver to</h2>
          <p className="text-[13px] text-text-muted">
            Choose one of your addresses. The seller sees it once they confirm your order. The quotation&apos;s price and delivery time are for {quote.buyer.deliveryCity}, {quote.buyer.deliveryCountryName}.
          </p>
        </div>
        <AddressPicker
          value={addressId}
          onChange={(id) => {
            setPicked(id);
            setProblem(null);
          }}
          error={
            problem === "missing"
              ? "Add a delivery address to confirm the order."
              : problem === "unverified" && !items.find((item) => item.id === addressId)?.phoneVerified
                ? "Verify the mobile number of this address, then confirm the order."
                : undefined
          }
        />
      </section>

      <aside aria-label="Order summary" className="flex flex-col gap-4 rounded-[20px] border border-line p-4 sm:p-5">
        <div className="flex flex-col gap-1 leading-[normal]">
          <p className="text-[17px] font-medium text-text-strong">Quotation {quote.reference}</p>
          <p className="text-[13px] text-text-muted">From {quote.seller.companyName} · delivery within {quote.deliveryDays} day{quote.deliveryDays === 1 ? "" : "s"} after the seller confirms</p>
        </div>
        <ul className="flex flex-col divide-y divide-line text-sm">
          {quote.items.map((item) => (
            <li key={item.position} className="flex justify-between gap-3 py-2">
              <span className="min-w-0 break-words text-text-strong">
                {item.quantity} × {item.partNumber ? `${item.partNumber} ` : ""}
                {item.description}
              </span>
              <span className="shrink-0 text-text-strong tabular-nums">{formatMoney(item.amount)}</span>
            </li>
          ))}
        </ul>
        <dl className="flex flex-col gap-1.5 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-text-muted">Shipping</dt>
            <dd className="text-text-strong tabular-nums">{quote.shipping.amountMinor === 0 ? "Free" : formatMoney(quote.shipping)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-text-muted">{quote.vatRateBp > 0 ? `VAT ${quote.vatRateBp / 100}%` : "VAT"}</dt>
            <dd className="text-text-strong tabular-nums">{quote.vatRateBp > 0 ? formatMoney(quote.vat) : "Not charged"}</dd>
          </div>
          <div className="mt-1 flex justify-between gap-4 border-t border-line pt-2.5 text-base">
            <dt className="font-medium text-text-strong">Total</dt>
            <dd className="font-semibold text-text-strong tabular-nums">{formatMoney(quote.total)}</dd>
          </div>
        </dl>
        <div className="flex items-center gap-2.5 rounded-[14px] bg-surface px-3.5 py-3">
          <Banknote aria-hidden className="size-5 shrink-0 text-text-muted" />
          <p className="text-sm leading-[1.4] text-text-strong">
            <span className="font-medium">Cash on delivery.</span> You pay {quote.seller.companyName} when the parts arrive.{" "}
            <Link href="/cancellation-policy" target="_blank" className="text-text-muted underline hover:text-text-strong">
              Cancellation policy
            </Link>
          </p>
        </div>
        <button
          type="submit"
          disabled={busy}
          className={cn("flex h-12 items-center justify-center gap-2 rounded-full bg-side-accent px-6 text-[15px] font-semibold text-white hover:opacity-90 disabled:opacity-60", focusRing)}
        >
          {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
          {placing ? "Placing order…" : `Place order · ${formatMoney(quote.total)}`}
        </button>
        <p className="text-[13px] leading-[1.45] text-text-muted">
          Nothing to pay now. The seller confirms within {ORDER_LIMITS.sellerConfirmHours} hours; you can cancel until it ships.
        </p>
      </aside>
    </form>
  );
}
