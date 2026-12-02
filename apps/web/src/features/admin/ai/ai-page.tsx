"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminAiStatusSchema, type AdminAiStatus, type AdminAiSwitchInput } from "@/schemas";
import { CircleAlert, Power, PowerOff } from "lucide-react";
import { useState, type ReactNode } from "react";
import Image from "next/image";
import { PageLoader } from "@/components/ui/logo-loader";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { adminRequest } from "../api";
import { ConfirmDialog } from "../confirm-dialog";
import { formatDateTime } from "../orders/parts";
import { focusRing, Panel } from "../sellers/parts";
import { StatusIcon } from "@/components/ui/status-icon";

/**
 * Admin "Muhrak AI" (2 Dec 2026, Day 15): switch photo recognition on or off
 * (password and reason, audited) and see what it costs this month. Off takes
 * effect at once; buyers and sellers then fill in the details themselves.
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

/**
 * Dressed like the buyer's Muhrak AI page (developer request, 2 Dec 2026):
 * the Muhrak logo, a divider and "Muhrak AI" in the Muhrak blue (Manrope),
 * the AI font, its soft blue glow and the Muhrak mark that turns while AI runs.
 */
export function AiPage() {
  const status = useAiStatus();
  return (
    <div className="relative isolate flex flex-col gap-5 font-ai">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-10 right-0 -z-10 h-[360px] w-[min(720px,100%)] bg-[radial-gradient(50%_55%_at_80%_30%,rgba(132,201,232,0.30),transparent_70%),radial-gradient(40%_50%_at_45%_10%,rgba(87,127,186,0.16),transparent_70%)]"
      />
      <header className="flex flex-col gap-4">
        <h1 className="sr-only">Muhrak AI</h1>
        <div className="flex items-center gap-3">
          <Image src="/auth/muhrak-logo.svg" alt="Muhrak" width={128} height={24.44} />
          <span aria-hidden className="h-5 w-px bg-black/12" />
          <span className="font-[family-name:var(--font-manrope)] text-[15px] font-semibold whitespace-nowrap text-sky-blue">Muhrak AI</span>
        </div>
        <div className="flex flex-col gap-2">
          <p className="font-ai-serif text-[24px] leading-[1.25] tracking-[-0.01em] text-[#8b8d96] sm:text-[30px]">Photo recognition for buyers and sellers.</p>
          <p className="text-[15px] text-ink-tertiary">Switch it off at any time; everyone then fills in the details themselves.</p>
        </div>
      </header>
      {status.isPending ? (
        <PageLoader />
      ) : status.isError ? (
        <p role="alert" className="rounded-[12px] bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Could not load the AI status. Reload the page.
        </p>
      ) : (
        <AiView status={status.data} />
      )}
    </div>
  );
}

function AiView({ status }: { status: AdminAiStatus }) {
  const [asking, setAsking] = useState(false);
  const change = useAiSwitch();
  const toast = useToast();
  const turnOn = !status.switchedOn;
  const share = status.monthlyBudgetMicroUsd > 0 ? Math.min(1, status.spentThisMonthMicroUsd / status.monthlyBudgetMicroUsd) : 0;

  return (
    <>
      <Panel label="Switch" className="gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <span aria-hidden className={cn("flex size-14 shrink-0 items-center justify-center rounded-[18px]", status.running ? "bg-sky-blue/10" : "bg-black/[0.04]")}>
            <span className={cn("ai-mark block h-[22px] w-[26px]", status.running ? "ai-mark-working" : "opacity-40 grayscale")} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 leading-[normal]">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-medium text-text-strong">{status.running ? "AI is running" : "AI is off"}</h2>
              <StatusIcon status={status.running ? { label: "On for users", tone: "info", icon: Power } : { label: "Off for users", tone: "warning", icon: PowerOff }} withLabel />
            </div>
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
              "h-10 rounded-full px-5 text-sm font-medium",
              turnOn ? "bg-sky-blue text-white hover:opacity-90" : "border-[1.5px] border-destructive text-destructive hover:bg-destructive/8",
              focusRing,
            )}
          >
            {turnOn ? "Switch AI on" : "Switch AI off"}
          </button>
        </div>
        {!status.serverReady ? (
          <p className="flex items-start gap-2 rounded-[14px] bg-admin-orange/10 px-4 py-3 text-sm text-text-body">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-admin-orange" />
            The server setting keeps AI off (AI_ENABLED or the provider key). This switch only works once the server allows AI.
          </p>
        ) : null}
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel label="This month" className="gap-4">
          <h2 className="text-lg font-medium text-text-strong">This month</h2>
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-text-muted">Spent of the monthly cap</span>
              <span className="text-text-strong tabular-nums">
                {usd(status.spentThisMonthMicroUsd)} of {usd(status.monthlyBudgetMicroUsd)}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-label="Budget used">
              <div
                className={cn("h-full rounded-full", share >= 0.9 ? "bg-destructive" : share >= 0.7 ? "bg-admin-orange" : "bg-linear-to-r from-sky-light to-sky-blue")}
                style={{ width: `${share * 100}%` }}
              />
            </div>
            <p className="text-xs text-text-subtle">When the cap is reached AI stops by itself until next month.</p>
          </div>
          <div className="flex flex-col">
            <Fact label="Photos read in the last 24 hours">{status.identificationsToday.toLocaleString("en-US")}</Fact>
            <Fact label="Photos read this month">{status.identificationsThisMonth.toLocaleString("en-US")}</Fact>
            <Fact label="Limit per user per day">{status.dailyLimitPerUser.toLocaleString("en-US")}</Fact>
          </div>
        </Panel>

        <Panel label="Setup" className="gap-1">
          <h2 className="mb-2 text-lg font-medium text-text-strong">Setup</h2>
          <Fact label="Model">{status.model}</Fact>
          <Fact label="Who can use it">{status.tier === "paid" ? "Everyone" : "Test accounts only (free tier)"}</Fact>
          <Fact label="Server allows AI">{status.serverReady ? "Yes" : "No"}</Fact>
          <Fact label="Admin switch">{status.switchedOn ? "On" : "Off"}</Fact>
        </Panel>
      </div>

      <Panel label="Changes" className="gap-3">
        <h2 className="text-lg font-medium text-text-strong">Changes</h2>
        {status.history.length === 0 ? (
          <p className="text-sm text-text-muted">No changes yet.</p>
        ) : (
          <ul className="flex flex-col">
            {status.history.map((entry) => (
              <li key={entry.at} className="flex flex-col gap-1 border-t border-line py-3 first:border-t-0">
                <p className="text-sm text-text-strong">
                  <span className="font-medium">{entry.switchedOn ? "Switched on" : "Switched off"}</span> by {entry.by}
                  <span className="text-text-subtle"> · {formatDateTime(entry.at)}</span>
                </p>
                {entry.reason ? <p className="text-sm break-words text-text-body">{entry.reason}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>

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

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line py-2.5 text-sm first-of-type:border-t-0">
      <span className="shrink-0 text-text-muted">{label}</span>
      <span className="min-w-0 text-right break-words text-text-strong">{children}</span>
    </div>
  );
}
