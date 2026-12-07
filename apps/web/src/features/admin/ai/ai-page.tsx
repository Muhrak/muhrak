"use client";

import { CircleAlertIcon } from "@/components/icons/status-icons";
import { InlineAlert } from "@/components/ui/alert";
import { PowerIcon, PowerOffIcon } from "@/components/icons/status-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminAiStatusSchema, type AdminAiStatus, type AdminAiSwitchInput } from "@/schemas";
import { useState, type ReactNode } from "react";
import { PageLoader } from "@/components/ui/logo-loader";
import { StatusIcon } from "@/components/ui/status-icon";
import { useToast } from "@/components/ui/toast";
import { AiMark } from "@/features/ai/ai-mark";
import { cn } from "@/lib/utils";
import { adminRequest } from "../api";
import { ConfirmDialog } from "../confirm-dialog";
import { formatDateTime } from "../orders/parts";
import { AdminPageHeader } from "../page-header";
import { focusRing, Panel, raised } from "../sellers/parts";

/**
 * Admin "Muhrak AI" (2 Dec 2026, Day 15): switch photo recognition on or off
 * (password and reason, audited) and see what it costs this month. Off takes
 * effect at once; buyers and sellers then fill in the details themselves.
 *
 * Redesigned 6 Dec 2026 (developer request) in the console's own style, like
 * Orders: the standard page header, a status panel with the switch, number
 * tiles, then setup and the change log. No AI font or glow.
 *
 * 7 Dec 2026 (developer request): the new Muhrak AI logo leads the status
 * panel: the dot mark in a tile (its working animation runs while AI is on
 * for users; still and faded when off) and the "muhrak ai" wordmark.
 */

const KEY = ["admin", "ai"] as const;

function useAiStatus() {
  return useQuery({ queryKey: KEY, queryFn: () => adminRequest("/v1/admin/ai", adminAiStatusSchema), refetchInterval: 60_000 });
}

function useAiSwitch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminAiSwitchInput) => adminRequest("/v1/admin/ai/switch", adminAiStatusSchema, { method: "POST", body: input }),
    onSuccess: (status) => queryClient.setQueryData(KEY, status),
  });
}

/** Micro US dollars as "US$1.23" (our own spend at the provider, not a user's money). */
function usd(micro: number): string {
  return `US$${(micro / 1_000_000).toFixed(2)}`;
}

export function AiPage() {
  const status = useAiStatus();
  return (
    <>
      <AdminPageHeader title="Muhrak AI" description="Photo recognition for buyers and sellers. When it is off, everyone fills in the details themselves." />
      {status.isPending ? (
        <PageLoader />
      ) : status.isError ? (
        <InlineAlert tone="error" size="sm" title="Could not load the AI status. Reload the page." />
      ) : (
        <AiView status={status.data} />
      )}
    </>
  );
}

function AiView({ status }: { status: AdminAiStatus }) {
  const [asking, setAsking] = useState(false);
  const change = useAiSwitch();
  const toast = useToast();
  const turnOn = !status.switchedOn;
  const share = status.monthlyBudgetMicroUsd > 0 ? Math.min(1, status.spentThisMonthMicroUsd / status.monthlyBudgetMicroUsd) : 0;
  const nearCap = share >= 0.7;

  return (
    <>
      <Panel label="AI status" className="gap-4">
        <div className="flex flex-wrap items-center gap-4 sm:gap-5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-surface text-text-strong sm:size-16 sm:rounded-[20px]">
            <AiMark working={status.running} className={cn("h-6 w-auto sm:h-8", !status.running && "opacity-35")} />
          </span>
          <div className="flex min-w-0 flex-1 basis-[200px] flex-col gap-1.5 leading-[normal]">
            <h2 className="flex items-center gap-2 text-xl font-medium text-text-strong">
              {status.running ? "AI is on" : "AI is off"}
              <StatusIcon
                status={status.running ? { label: "On for users", tone: "success", icon: PowerIcon } : { label: "Off for users", tone: "warning", icon: PowerOffIcon }}
                tip="right"
              />
            </h2>
            <p className="text-sm text-text-muted">
              {status.running ? "Buyers and sellers can fill in a part from a photo." : (status.offReason ?? "Buyers and sellers fill in the details themselves.")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              change.reset();
              setAsking(true);
            }}
            className={cn(
              "h-11 rounded-full px-6 text-sm font-semibold max-sm:w-full",
              turnOn ? "bg-sidebar-bg text-white hover:opacity-90" : "border-[1.5px] border-destructive text-destructive hover:bg-destructive/8",
              focusRing,
            )}
          >
            {turnOn ? "Switch AI on" : "Switch AI off"}
          </button>
        </div>
        {!status.serverReady ? (
          <InlineAlert tone="warning" size="sm" title="The server setting keeps AI off (AI_ENABLED or the provider key). This switch only works once the server allows AI." />
        ) : null}
      </Panel>

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Spent this month" value={usd(status.spentThisMonthMicroUsd)} alert={nearCap}>
          <div className="mt-1 flex flex-col gap-1.5">
            <div
              className="h-1.5 overflow-hidden rounded-full bg-surface"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(share * 100)}
              aria-label="Monthly cap used"
            >
              <div
                className={cn("h-full rounded-full", share >= 0.9 ? "bg-destructive" : nearCap ? "bg-admin-orange" : "bg-sidebar-bg")}
                style={{ width: `${share > 0 ? Math.max(share * 100, 2) : 0}%` }}
              />
            </div>
            <p className="text-[13px] text-text-subtle">of the {usd(status.monthlyBudgetMicroUsd)} cap. AI stops by itself at the cap.</p>
          </div>
        </Tile>
        <Tile label="Photos, last 24 hours" value={status.identificationsToday.toLocaleString("en-US")} note="Read by the AI" />
        <Tile label="Photos this month" value={status.identificationsThisMonth.toLocaleString("en-US")} note="Since the 1st" />
        <Tile label="Limit per user" value={status.dailyLimitPerUser.toLocaleString("en-US")} note="Photos per day" />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel label="Setup" className="gap-1">
          <h2 className="mb-2 text-lg leading-[normal] font-medium text-text-strong">Setup</h2>
          <Fact label="Model">{status.model}</Fact>
          <Fact label="Who can use it">{status.tier === "paid" ? "Everyone" : "Test accounts only (free tier)"}</Fact>
          <Fact label="Server allows AI">{status.serverReady ? "Yes" : "No"}</Fact>
          <Fact label="Admin switch">{status.switchedOn ? "On" : "Off"}</Fact>
        </Panel>

        <Panel label="Changes" className="gap-1">
          <h2 className="mb-2 text-lg leading-[normal] font-medium text-text-strong">Changes</h2>
          {status.history.length === 0 ? (
            <p className="py-2.5 text-sm text-text-muted">No changes yet.</p>
          ) : (
            <ul className="flex flex-col">
              {status.history.map((entry) => (
                <li key={entry.at} className="flex items-start gap-3 border-t border-line py-3 first:border-t-0">
                  <StatusIcon
                    status={entry.switchedOn ? { label: "Switched on", tone: "success", icon: PowerIcon } : { label: "Switched off", tone: "warning", icon: PowerOffIcon }}
                    tip="right"
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5 leading-snug">
                    <p className="text-sm text-text-strong">
                      <span className="font-medium">{entry.switchedOn ? "Switched on" : "Switched off"}</span> by {entry.by}
                    </p>
                    {entry.reason ? <p className="text-sm break-words text-text-body">{entry.reason}</p> : null}
                  </div>
                  <span className="shrink-0 pt-px text-[13px] text-text-subtle tabular-nums">{formatDateTime(entry.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {asking ? (
        <ConfirmDialog
          title={turnOn ? "Switch AI on?" : "Switch AI off?"}
          summary={
            turnOn
              ? "Buyers and sellers can fill in parts from photos again (within the monthly cap)."
              : "Photo recognition stops at once for everyone; photos waiting in the queue are not sent. Buyers and sellers fill in the details themselves."
          }
          reasonLabel="Reason (kept in the log)"
          reasonMin={3}
          reasonMax={300}
          confirmLabel={turnOn ? "Switch on" : "Switch off"}
          danger={!turnOn}
          pending={change.isPending}
          error={change.error}
          onClose={() => setAsking(false)}
          onConfirm={(input, done) =>
            change.mutate(
              { switchedOn: turnOn, reason: input.reason, password: input.password },
              {
                onSuccess: () => {
                  setAsking(false);
                  toast.success(turnOn ? "AI switched on." : "AI switched off.");
                },
                onError: done.failed,
              },
            )
          }
        />
      ) : null}
    </>
  );
}

/** A number tile, the same as the Orders KPIs. */
function Tile({ label, value, note, alert = false, children }: { label: string; value: string; note?: string; alert?: boolean; children?: ReactNode }) {
  return (
    <div className={cn(raised, "flex flex-col gap-1.5 rounded-[24px] bg-panel px-[26px] py-[22px] leading-[normal]")}>
      <p className="flex items-center gap-1.5 text-[15px] text-text-body">
        {label}
        {alert ? <CircleAlertIcon aria-hidden strokeWidth={1.75} className="size-4 text-admin-orange" /> : null}
      </p>
      <p className={cn("text-[40px] font-light tracking-[-0.02em] tabular-nums", alert ? "text-admin-orange" : "text-text-strong")}>{value}</p>
      {children ?? <p className="min-h-4 text-[13px] text-text-subtle">{note}</p>}
    </div>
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
