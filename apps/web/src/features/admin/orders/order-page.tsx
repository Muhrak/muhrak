"use client";

import { CircleAlertIcon } from "@/components/icons/status-icons";
import { InlineAlert } from "@/components/ui/alert";
import { formatMoney, type AdminOrderDetail, type ResolveOutcome } from "@/schemas";
import { ArrowLeft, Lock } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { PageLoader } from "@/components/ui/logo-loader";
import { useToast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { StatusIcon } from "@/components/ui/status-icon";
import { focusRing, Panel } from "../sellers/parts";
import { useOrderAction, useOrderDetail } from "./api";
import { ACTOR_LABEL, ADMIN_ORDER_STATUS, formatDateTime, OUTCOME } from "./parts";

/**
 * One order for an admin (29 Nov 2026): amounts, both sides, delivery,
 * the problem report, the full history (with internal notes) and the
 * actions that fit its status now: resolve the problem, cancel, add a note.
 */
export function OrderPage({ orderId }: { orderId: string }) {
  const detail = useOrderDetail(orderId);
  return (
    <>
      <Link href="/admin/orders" className={cn("flex w-fit items-center gap-1.5 rounded-sm text-sm font-medium text-text-muted hover:text-text-strong", focusRing)}>
        <ArrowLeft aria-hidden className="size-4" />
        Orders
      </Link>
      {detail.isPending ? (
        <PageLoader />
      ) : detail.isError ? (
        <InlineAlert tone="error" size="sm" title={detail.error instanceof ApiError && detail.error.status === 404 ? "This order does not exist." : "Could not load this order. Reload the page."} />
      ) : (
        <OrderView data={detail.data} />
      )}
    </>
  );
}

type Dialog = { kind: "cancel" } | { kind: "resolve"; outcome: ResolveOutcome } | null;

function OrderView({ data }: { data: AdminOrderDetail }) {
  const { order, buyer, seller, problem, actions } = data;
  const [dialog, setDialog] = useState<Dialog>(null);
  const status = ADMIN_ORDER_STATUS[order.status];
  const problemOpen = Boolean(problem && !problem.resolvedAt);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 leading-[normal]">
          <h1 className="text-[26px] font-medium tracking-[-0.02em] text-text-strong sm:text-[32px]">Order {order.reference}</h1>
          <div className="flex flex-wrap items-center gap-2 text-[15px] text-text-muted">
            {/* An order detail page: the rubber stamp, as on the buyer and seller order pages. */}
            <StatusIcon status={{ label: status.label, tone: status.tone, icon: status.icon }} withLabel />
            <span>Placed {formatDateTime(order.createdAt)}</span>
            <span aria-hidden>·</span>
            <span>{order.paymentMethod === "cash_on_delivery" ? "Cash on delivery" : "Online payment"}</span>
          </div>
        </div>
      </div>

      {problem ? (
        <section
          aria-label="Problem report"
          className={cn(
            "flex flex-col gap-3 rounded-[24px] px-5 py-5 sm:px-[26px]",
            problemOpen ? "border border-admin-orange/35 bg-admin-orange/8" : "bg-panel",
          )}
        >
          <div className="flex items-center gap-2">
            {problemOpen ? <CircleAlertIcon aria-hidden strokeWidth={1.75} className="size-5 text-admin-orange" /> : null}
            <h2 className="text-lg font-medium text-text-strong">{problemOpen ? "The buyer reported a problem" : "Problem report (resolved)"}</h2>
          </div>
          <p className="text-[13px] text-text-muted">Reported {formatDateTime(problem.reportedAt)}</p>
          <p className="text-sm leading-[1.45] break-words whitespace-pre-line text-text-body">{problem.note}</p>
          {problem.resolvedAt ? (
            <InlineAlert tone="success" title={<>Resolved {formatDateTime(problem.resolvedAt)}{problem.resolvedByName ? ` by ${problem.resolvedByName}` : ""}</>}>
              <p className="text-sm leading-[1.45] break-words whitespace-pre-line text-text-body">{problem.resolution}</p>
            </InlineAlert>
          ) : actions.resolve.length > 0 ? (
            <div className="flex flex-col gap-2 pt-1">
              <p className="text-[13px] text-text-muted">Talk to both sides (their details are below), then decide. Both are emailed your note.</p>
              <div className="flex flex-wrap gap-2.5">
                {actions.resolve.map((outcome) => (
                  <button
                    key={outcome}
                    type="button"
                    onClick={() => setDialog({ kind: "resolve", outcome })}
                    className={cn(
                      "h-10 rounded-full px-5 text-sm font-medium",
                      outcome === "cancel" ? "border-[1.5px] border-destructive text-destructive hover:bg-destructive/8" : outcome === "complete" ? "bg-sidebar-bg text-white hover:opacity-90" : "border border-black/30 text-text-strong hover:bg-black/4",
                      focusRing,
                    )}
                  >
                    {OUTCOME[outcome].label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel label="Buyer" className="gap-1">
          <h2 className="pb-2 text-lg leading-[normal] font-medium text-text-strong">Buyer</h2>
          <Fact label="Name">
            <Link href={`/admin/users/${buyer.id}`} className={cn("rounded-sm font-medium text-text-strong hover:underline", focusRing)}>
              {buyer.name}
            </Link>
          </Fact>
          <Fact label="Email">{buyer.email ?? "–"}</Fact>
          {order.delivery ? (
            <>
              <Fact label="Recipient">{order.delivery.recipientName}</Fact>
              <Fact label="Phone">
                <a href={`tel:${order.delivery.phone.replace(/[^\d+]/g, "")}`} className={cn("rounded-sm hover:underline", focusRing)}>
                  {order.delivery.phone}
                </a>
              </Fact>
            </>
          ) : null}
        </Panel>
        <Panel label="Seller" className="gap-1">
          <h2 className="pb-2 text-lg leading-[normal] font-medium text-text-strong">Seller</h2>
          <Fact label="Company">
            <Link href={`/admin/users/${seller.id}`} className={cn("rounded-sm font-medium text-text-strong hover:underline", focusRing)}>
              {seller.companyName}
            </Link>
          </Fact>
          <Fact label="Email">{seller.email ?? "–"}</Fact>
          <Fact label="Delivers within">
            {order.deliveryDays} day{order.deliveryDays === 1 ? "" : "s"}
          </Fact>
          {order.courier || order.trackingNumber ? <Fact label="Shipping">{[order.courier, order.trackingNumber].filter(Boolean).join(" · ")}</Fact> : null}
        </Panel>
        <Panel label="Amounts" className="gap-1">
          <h2 className="pb-2 text-lg leading-[normal] font-medium text-text-strong">Amounts</h2>
          <Fact label="Items">{formatMoney(order.subtotal)}</Fact>
          <Fact label="Shipping">{order.shipping.amountMinor === 0 ? "Free" : formatMoney(order.shipping)}</Fact>
          <Fact label={order.vatRateBp > 0 ? `VAT ${order.vatRateBp / 100}%` : "VAT"}>{order.vatRateBp > 0 ? formatMoney(order.vat) : "Not charged"}</Fact>
          <Fact label="Total">
            <span className="font-semibold">{formatMoney(order.total)}</span>
          </Fact>
          <p className="pt-1 text-[12px] text-text-subtle">Quotation {order.quotationReference || "–"}</p>
        </Panel>
      </div>

      {order.delivery ? (
        <Panel label="Delivery address" className="gap-1.5">
          <h2 className="text-lg leading-[normal] font-medium text-text-strong">Delivery address</h2>
          <p className="text-sm leading-[1.45] break-words text-text-body">
            {order.delivery.addressLine}, {order.delivery.city}, {order.delivery.countryName}
          </p>
          {order.delivery.notes ? <p className="text-[13px] break-words text-text-muted">Notes: {order.delivery.notes}</p> : null}
        </Panel>
      ) : null}

      {order.status === "cancelled" || order.status === "refused" ? (
        <Panel label="Outcome" className="gap-1.5">
          <h2 className="text-lg leading-[normal] font-medium text-text-strong">{order.status === "cancelled" ? "Why it was cancelled" : "Refused at delivery"}</h2>
          <p className="text-sm break-words text-text-body">
            {order.status === "cancelled"
              ? `${order.cancelledBy ? ACTOR_LABEL[order.cancelledBy] : "Unknown"}: ${order.cancelReason ?? "no reason given"}`
              : `Seller's note: ${order.refuseReason ?? "none"}`}
          </p>
        </Panel>
      ) : null}

      <History data={data} />

      {actions.cancel ? (
        <Panel label="Cancel order" className="gap-3">
          <div className="flex flex-col gap-1 leading-[normal]">
            <h2 className="text-lg font-medium text-text-strong">Cancel this order</h2>
            <p className="text-[13px] text-text-subtle">
              Only when the deal cannot go ahead (for example the seller was suspended). Both sides are emailed your reason; the quotation is withdrawn.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDialog({ kind: "cancel" })}
            className={cn("h-10 w-fit rounded-full border-[1.5px] border-destructive px-5 text-sm font-medium text-destructive hover:bg-destructive/8", focusRing)}
          >
            Cancel order
          </button>
        </Panel>
      ) : null}

      {dialog ? <ActionDialog data={data} dialog={dialog} onClose={() => setDialog(null)} /> : null}
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line py-2.5 text-sm first-of-type:border-t-0">
      <span className="shrink-0 text-text-muted">{label}</span>
      <span className="min-w-0 text-right break-words text-text-strong">{children}</span>
    </div>
  );
}

/** Every status change and note, oldest first, and a box to add an internal note. */
function History({ data }: { data: AdminOrderDetail }) {
  const action = useOrderAction(data.order.id);
  const toast = useToast();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (action.isPending) return;
    if (note.trim().length < 3) return setError("Write at least 3 characters.");
    setError(undefined);
    action.mutate(
      { kind: "notes", input: { note: note.trim() } },
      {
        onSuccess: () => {
          setNote("");
          toast.success("Note added.");
        },
        onError: (failure) => setError(failure instanceof ApiError ? failure.message : "Could not add the note. Try again."),
      },
    );
  }

  return (
    <Panel label="History" className="gap-3">
      <h2 className="text-lg leading-[normal] font-medium text-text-strong">History</h2>
      {data.events.length === 0 ? (
        <p className="text-sm text-text-muted">No history yet.</p>
      ) : (
        <ol className="flex flex-col">
          {data.events.map((event, index) => {
            const changed = event.from !== event.to;
            return (
              <li key={`${event.createdAt}-${index}`} className={cn("flex flex-col gap-1 py-3", index > 0 && "border-t border-line")}>
                <p className="flex flex-wrap items-center gap-x-2 text-sm text-text-strong">
                  <span className="font-medium">
                    {changed ? (event.from ? `${ADMIN_ORDER_STATUS[event.from].label} → ${ADMIN_ORDER_STATUS[event.to].label}` : ADMIN_ORDER_STATUS[event.to].label) : event.internal ? "Internal note" : "Note"}
                  </span>
                  {event.internal ? (
                    <span className="flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[11px] text-text-muted">
                      <Lock aria-hidden className="size-3" />
                      Admins only
                    </span>
                  ) : null}
                  <span className="text-text-muted">
                    {event.actorName ? `${event.actorName} (${ACTOR_LABEL[event.actor].toLowerCase()})` : ACTOR_LABEL[event.actor]} · {formatDateTime(event.createdAt)}
                  </span>
                </p>
                {event.note ? <p className="text-[13px] leading-[1.45] break-words whitespace-pre-line text-text-body">{event.note}</p> : null}
              </li>
            );
          })}
        </ol>
      )}
      <form onSubmit={submit} noValidate className="flex flex-col gap-2 border-t border-line pt-3">
        <label htmlFor="order-note" className="text-[13px] text-text-muted">
          Internal note (admins only: calls made, what each side said)
        </label>
        <textarea
          id="order-note"
          rows={2}
          maxLength={1000}
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
            setError(undefined);
          }}
          className={cn("w-full resize-none rounded-[12px] border border-line px-[15px] py-2.5 text-sm leading-[1.4] text-text-strong", focusRing)}
        />
        {error ? (
          <p role="alert" className="text-[13px] text-destructive">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={action.isPending || note.trim().length === 0}
          className={cn("h-9 w-fit rounded-full bg-sidebar-bg px-4 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-45", focusRing)}
        >
          {action.isPending ? "Adding…" : "Add note"}
        </button>
      </form>
    </Panel>
  );
}

function ActionDialog({ data, dialog, onClose }: { data: AdminOrderDetail; dialog: Exclude<Dialog, null>; onClose: () => void }) {
  const action = useOrderAction(data.order.id);
  const toast = useToast();
  const [note, setNote] = useState("");
  const [password, setPassword] = useState("");
  const [localError, setLocalError] = useState<string>();
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const pendingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    pendingRef.current = action.isPending;
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    noteRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pendingRef.current) onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const close = () => {
    if (!action.isPending) onClose();
  };

  const cancel = dialog.kind === "cancel" || dialog.outcome === "cancel";
  const title = dialog.kind === "cancel" ? `Cancel order ${data.order.reference}?` : `${OUTCOME[dialog.outcome].label}?`;
  const summary =
    dialog.kind === "cancel"
      ? `The order is cancelled and its quotation withdrawn. ${data.buyer.name} and ${data.seller.companyName} are emailed your reason.`
      : `${OUTCOME[dialog.outcome].hint} ${data.buyer.name} and ${data.seller.companyName} are emailed your note, and the problem report is closed.`;
  const min = 10;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (action.isPending) return;
    setLocalError(undefined);
    if (note.trim().length < min) return setLocalError(`Write at least ${min} characters.`);
    if (!password) return setLocalError("Enter your password.");
    const request =
      dialog.kind === "cancel"
        ? ({ kind: "cancel", input: { reason: note.trim(), password } } as const)
        : ({ kind: "resolve", input: { outcome: dialog.outcome, note: note.trim(), password } } as const);
    action.mutate(request, {
      onSuccess: () => {
        onClose();
        toast.success(dialog.kind === "cancel" ? "Order cancelled." : "Problem resolved.");
      },
      onError: () => setPassword(""),
    });
  }

  const error = localError ?? (action.error ? (action.error instanceof ApiError ? action.error.message : "Something went wrong. Please try again.") : undefined);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex max-h-[90dvh] w-full max-w-[480px] flex-col gap-4 overflow-y-auto rounded-[24px] bg-panel px-6 py-6 font-portal">
        <h2 id={titleId} className="text-xl leading-[normal] font-medium text-text-strong">{title}</h2>
        <p className="text-sm leading-[1.45] text-text-body">{summary}</p>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label htmlFor="order-action-note" className="text-[13px] leading-[normal] text-text-muted">
              {dialog.kind === "cancel" ? "Reason (both sides see this)" : "Your decision (both sides see this)"}
            </label>
            <textarea
              ref={noteRef}
              id="order-action-note"
              rows={3}
              maxLength={dialog.kind === "cancel" ? 500 : 1000}
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                setLocalError(undefined);
              }}
              className={cn("w-full resize-none rounded-[12px] border border-line px-[15px] py-3 text-[15px] leading-[1.4] text-text-strong", focusRing)}
            />
            <p className="text-xs text-text-subtle">At least {min} characters</p>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="order-action-password" className="text-[13px] leading-[normal] text-text-muted">Your admin password</label>
            <input
              id="order-action-password"
              type="password"
              autoComplete="current-password"
              maxLength={200}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setLocalError(undefined);
              }}
              className={cn("h-[46px] w-full rounded-[12px] border border-line px-[15px] text-[15px] text-text-strong", focusRing)}
            />
          </div>
          {error ? (
            <InlineAlert tone="error" size="sm" title={error} />
          ) : null}
          <div className="flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              onClick={close}
              disabled={action.isPending}
              className={cn("h-9 rounded-full border border-black/30 px-4 text-[13px] font-medium text-text-strong hover:bg-black/4 disabled:opacity-60", focusRing)}
            >
              Back
            </button>
            <button
              type="submit"
              disabled={action.isPending}
              className={cn("h-9 rounded-full px-4 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-60", cancel ? "bg-destructive" : "bg-sidebar-bg", focusRing)}
            >
              {action.isPending ? "Working…" : dialog.kind === "cancel" ? "Cancel order" : OUTCOME[dialog.outcome].label}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
