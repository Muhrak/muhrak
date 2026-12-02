"use client";

import type { AdminUserDetail } from "@/schemas";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { PageLoader } from "@/components/ui/logo-loader";
import { useToast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Avatar, focusRing, formatDate, Panel, StatusChip, VERIFICATION } from "../sellers/parts";
import { useUserAction, useUserDetail } from "./api";
import { ACCOUNT_STATUS, EVENT_LABEL, formatDateTime, ROLE_ICON, ROLE_LABEL } from "./parts";

/**
 * One buyer or seller account (29 Nov 2026): who they are, what they did,
 * and the admin actions. Suspend and reinstate ask for a reason and the
 * admin's password; every action is in the history below (audit log).
 */
export function UserPage({ userId }: { userId: string }) {
  const detail = useUserDetail(userId);
  return (
    <>
      <Link href="/admin/users" className={cn("flex w-fit items-center gap-1.5 rounded-sm text-sm font-medium text-text-muted hover:text-text-strong", focusRing)}>
        <ArrowLeft aria-hidden className="size-4" />
        Users
      </Link>
      {detail.isPending ? (
        <PageLoader />
      ) : detail.isError ? (
        <p role="alert" className="rounded-[12px] bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {detail.error instanceof ApiError && detail.error.status === 404 ? "This user does not exist." : "Could not load this user. Reload the page."}
        </p>
      ) : (
        <Account user={detail.data} />
      )}
    </>
  );
}

type Dialog = "suspend" | "reinstate" | "sign-out" | "password-reset" | null;

function Account({ user }: { user: AdminUserDetail }) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const status = ACCOUNT_STATUS[user.status];
  const suspended = user.status === "suspended";

  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <Avatar name={user.fullName} onSurface />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 leading-[normal]">
          <h1 className="text-[26px] font-medium tracking-[-0.02em] break-words text-text-strong sm:text-[32px]">{user.fullName}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[15px] text-text-muted">{user.email}</span>
            <StatusChip tone="neutral" icon={ROLE_ICON[user.role]}>{ROLE_LABEL[user.role]}</StatusChip>
            <StatusChip tone={status.tone} icon={status.icon}>{status.label}</StatusChip>
          </div>
        </div>
      </div>

      {suspended ? (
        <section aria-label="Suspension" className="flex flex-col gap-2 rounded-[24px] border border-destructive/25 bg-destructive/6 px-5 py-5 sm:px-[26px]">
          <p className="text-[15px] font-medium text-text-strong">
            Suspended {user.suspendedAt ? formatDateTime(user.suspendedAt) : ""}
            {user.suspendedByName ? ` by ${user.suspendedByName}` : ""}
          </p>
          <p className="text-sm leading-[1.45] whitespace-pre-line text-text-body">{user.suspendedReason}</p>
          <p className="text-[13px] text-text-muted">
            They cannot sign in{user.role === "seller" ? ", and their store and products are hidden from buyers" : ""}. The reason was emailed to them.
          </p>
        </section>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel label="Account" className="gap-1">
          <h2 className="pb-2 text-xl leading-[normal] font-medium text-text-strong">Account</h2>
          <Fact label="Joined">{formatDate(user.createdAt)}</Fact>
          <Fact label="Email verified">{user.emailVerifiedAt ? formatDate(user.emailVerifiedAt) : "Not yet"}</Fact>
          <Fact label="Last sign-in">{user.lastSignInAt ? formatDateTime(user.lastSignInAt) : "Never"}</Fact>
          <Fact label="Devices signed in">{user.activeSessions}</Fact>
          {user.seller ? (
            <Fact label="Company">
              <Link href={`/admin/sellers/${user.id}`} className={cn("flex items-center gap-2 rounded-sm font-medium text-text-strong hover:underline", focusRing)}>
                {user.seller.companyName}
                <StatusChip tone={VERIFICATION[user.seller.verificationStatus].tone} icon={VERIFICATION[user.seller.verificationStatus].icon}>{VERIFICATION[user.seller.verificationStatus].label}</StatusChip>
              </Link>
            </Fact>
          ) : user.role === "seller" ? (
            <Fact label="Company">No company profile yet</Fact>
          ) : null}
        </Panel>

        <Panel label="Activity" className="gap-1">
          <h2 className="pb-2 text-xl leading-[normal] font-medium text-text-strong">Activity</h2>
          <Fact label={user.role === "buyer" ? "Quote requests sent" : "Quote requests received"}>{user.activity.requests}</Fact>
          <Fact label="Orders">{user.activity.orders}</Fact>
          <Fact label="Orders still running">
            <span className={cn(user.activity.openOrders > 0 && "font-medium text-admin-orange")}>{user.activity.openOrders}</span>
          </Fact>
        </Panel>
      </div>

      <Panel label="Actions" className="gap-4">
        <div className="flex flex-col gap-1 leading-[normal]">
          <h2 className="text-xl font-medium text-text-strong">Actions</h2>
          <p className="text-[13px] text-text-subtle">Every action is recorded below with your name.</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {suspended ? (
            <ActionButton onClick={() => setDialog("reinstate")} tone="dark">
              Reinstate account
            </ActionButton>
          ) : (
            <ActionButton onClick={() => setDialog("suspend")} tone="danger">
              Suspend account
            </ActionButton>
          )}
          <ActionButton onClick={() => setDialog("sign-out")} disabled={user.activeSessions === 0}>
            Sign out of all devices
          </ActionButton>
          <ActionButton onClick={() => setDialog("password-reset")} disabled={suspended}>
            Send password reset link
          </ActionButton>
        </div>
      </Panel>

      <Panel label="History" className="gap-1">
        <h2 className="pb-2 text-xl leading-[normal] font-medium text-text-strong">History</h2>
        {user.history.length === 0 ? (
          <p className="py-2 text-sm text-text-muted">No admin actions on this account yet.</p>
        ) : (
          <ol className="flex flex-col">
            {user.history.map((event, index) => (
              <li key={`${event.createdAt}-${index}`} className={cn("flex flex-col gap-1 py-3", index > 0 && "border-t border-line")}>
                <p className="text-sm text-text-strong">
                  <span className="font-medium">{EVENT_LABEL[event.action]}</span>
                  <span className="text-text-muted"> · {event.actorName} · {formatDateTime(event.createdAt)}</span>
                </p>
                {event.reason ? <p className="text-[13px] leading-[1.45] whitespace-pre-line text-text-body">{event.reason}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </Panel>

      {dialog ? <ActionDialog user={user} kind={dialog} onClose={() => setDialog(null)} /> : null}
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line py-3 text-sm first-of-type:border-t-0">
      <span className="text-text-muted">{label}</span>
      <span className="text-right text-text-strong">{children}</span>
    </div>
  );
}

function ActionButton({ children, onClick, tone, disabled }: { children: ReactNode; onClick: () => void; tone?: "danger" | "dark"; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "h-10 rounded-full px-5 text-sm font-medium disabled:opacity-45",
        tone === "danger"
          ? "border-[1.5px] border-destructive text-destructive hover:bg-destructive/8"
          : tone === "dark"
            ? "bg-sidebar-bg text-white hover:opacity-90"
            : "border border-black/30 text-text-strong hover:bg-black/4",
        focusRing,
      )}
    >
      {children}
    </button>
  );
}

const DIALOG = {
  suspend: { title: "Suspend this account?", action: "Suspend account", done: "Account suspended.", needsReason: true },
  reinstate: { title: "Reinstate this account?", action: "Reinstate account", done: "Account reinstated.", needsReason: true },
  "sign-out": { title: "Sign out of all devices?", action: "Sign them out", done: "Signed out of every device.", needsReason: false },
  "password-reset": { title: "Send a password reset link?", action: "Send link", done: "Password reset link sent.", needsReason: false },
} as const;

function ActionDialog({ user, kind, onClose }: { user: AdminUserDetail; kind: Exclude<Dialog, null>; onClose: () => void }) {
  const action = useUserAction(user.id);
  const toast = useToast();
  const text = DIALOG[kind];
  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  const [localError, setLocalError] = useState<string>();
  const firstRef = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const close = () => {
    if (!action.isPending) onClose();
  };
  const pendingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    pendingRef.current = action.isPending;
    onCloseRef.current = onClose;
  });
  // Focus once when the dialog opens; Escape closes unless a request is running.
  useEffect(() => {
    firstRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pendingRef.current) onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  let summary: string;
  switch (kind) {
    case "suspend":
      summary = `${user.fullName} is signed out everywhere and cannot sign in${user.role === "seller" ? "; their store and products disappear for buyers" : ""}. They get an email with your reason.${
        user.activity.openOrders > 0 ? ` They have ${user.activity.openOrders} order${user.activity.openOrders === 1 ? "" : "s"} still running: follow up with the other side.` : ""
      }`;
      break;
    case "reinstate":
      summary = `${user.fullName} can sign in again${user.role === "seller" ? " and their store comes back for buyers" : ""}. They get an email. Your note stays in the history only.`;
      break;
    case "sign-out":
      summary = `Every device signed in as ${user.fullName} is signed out. They can sign in again with their password.`;
      break;
    case "password-reset":
      summary = `${user.email} gets the usual "Reset your password" email. You never see the link or the new password.`;
      break;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (action.isPending) return;
    setLocalError(undefined);
    if (kind === "suspend" || kind === "reinstate") {
      if (reason.trim().length < 10) return setLocalError("Write a reason of at least 10 characters.");
      if (!password) return setLocalError("Enter your password.");
    }
    const request =
      kind === "suspend" || kind === "reinstate" ? { kind, input: { reason: reason.trim(), password } } : { kind };
    action.mutate(request, {
      onSuccess: () => {
        onClose();
        toast.success(text.done);
      },
      onError: () => setPassword(""),
    });
  }

  const error = localError ?? (action.error ? (action.error instanceof ApiError ? action.error.message : "Something went wrong. Please try again.") : undefined);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex max-h-[90dvh] w-full max-w-[480px] flex-col gap-4 overflow-y-auto rounded-[24px] bg-panel px-6 py-6 font-portal">
        <h2 id={titleId} className="text-xl leading-[normal] font-medium text-text-strong">{text.title}</h2>
        <p className="text-sm leading-[1.45] text-text-body">{summary}</p>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          {text.needsReason ? (
            <>
              <div className="flex flex-col gap-2">
                <label htmlFor="user-action-reason" className="text-[13px] leading-[normal] text-text-muted">
                  {kind === "suspend" ? "Reason (the user sees this)" : "Note for the history"}
                </label>
                <textarea
                  ref={firstRef}
                  id="user-action-reason"
                  rows={3}
                  maxLength={500}
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    setLocalError(undefined);
                  }}
                  className={cn("w-full resize-none rounded-[12px] border border-line px-[15px] py-3 text-[15px] leading-[1.4] text-text-strong", focusRing)}
                />
                <p className="text-xs text-text-subtle">{reason.trim().length}/500 · at least 10 characters</p>
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="user-action-password" className="text-[13px] leading-[normal] text-text-muted">Your admin password</label>
                <input
                  id="user-action-password"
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
            </>
          ) : null}
          {error ? (
            <p role="alert" className="rounded-[12px] bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>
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
              className={cn("h-9 rounded-full px-4 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-60", kind === "suspend" ? "bg-destructive" : "bg-sidebar-bg", focusRing)}
            >
              {action.isPending ? "Working…" : text.action}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
