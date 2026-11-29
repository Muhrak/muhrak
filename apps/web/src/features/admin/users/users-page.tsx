"use client";

import type { AccountStatus, AdminUserRole } from "@/schemas";
import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { Avatar, focusRing, formatDate, Panel, StatusChip } from "../sellers/parts";
import { useUserList, useUserStats } from "./api";
import { ACCOUNT_STATUS, ROLE_LABEL } from "./parts";

/**
 * Admin "Users" (29 Nov 2026): every buyer and seller account. Search by
 * name or email, filter by role and status, open an account to suspend,
 * reinstate, sign it out or send a password reset link.
 */
export function UsersPage() {
  return (
    <>
      <div className="flex flex-col gap-2 leading-[normal]">
        <h1 className="text-[28px] font-medium tracking-[-0.02em] text-text-strong sm:text-[40px]">Users</h1>
        <div className="flex flex-wrap items-center gap-2.5">
          <p className="text-base text-text-muted">Every buyer and seller account on Muhrak.</p>
          <span className="flex h-6 items-center gap-1.5 rounded-full bg-sidebar-bg px-2.5 text-[13px] font-medium text-white">
            <span aria-hidden className="size-1.5 rounded-full bg-admin-orange" />
            Admin
          </span>
        </div>
      </div>
      <Kpis />
      <AllUsers />
    </>
  );
}

function Kpis() {
  const stats = useUserStats().data;
  const cards = [
    { label: "Total users", value: stats?.total, note: stats ? `${stats.newThisWeek} new this week` : "" },
    { label: "Buyers", value: stats?.buyers, note: "Ask for parts and order" },
    { label: "Sellers", value: stats?.sellers, note: "Verification is in Sellers" },
    { label: "Suspended", value: stats?.suspended, note: stats ? `${stats.unverified} have not verified their email` : "" },
  ];
  return (
    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => (
        <div key={card.label} className="flex flex-col gap-1.5 rounded-[24px] bg-panel px-[26px] py-[22px] leading-[normal]">
          <p className="text-[15px] text-text-body">{card.label}</p>
          <p className="text-[46px] font-light tracking-[-0.02em] text-text-strong">{card.value ?? "–"}</p>
          <p className="min-h-4 text-[13px] text-text-subtle">{card.note}</p>
        </div>
      ))}
    </div>
  );
}

const ROLES: { label: string; role?: AdminUserRole }[] = [{ label: "All" }, { label: "Buyers", role: "buyer" }, { label: "Sellers", role: "seller" }];
const STATUSES: { label: string; status?: AccountStatus }[] = [
  { label: "Any status" },
  { label: "Active", status: "active" },
  { label: "Email not verified", status: "unverified" },
  { label: "Suspended", status: "suspended" },
];

function AllUsers() {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [role, setRole] = useState<AdminUserRole | undefined>();
  const [status, setStatus] = useState<AccountStatus | undefined>();
  const router = useRouter();
  // Search as you type, after a short pause.
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const list = useUserList({ q, role, status });
  const rows = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Panel label="All users" className="gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-xl leading-[normal] font-medium text-text-strong">All users</h2>
        <div role="tablist" aria-label="Filter by role" className="flex flex-wrap gap-1 rounded-full bg-surface p-1">
          {ROLES.map((item) => (
            <button
              key={item.label}
              type="button"
              role="tab"
              aria-selected={role === item.role}
              onClick={() => setRole(item.role)}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-[13px] font-medium",
                role === item.role ? "bg-sidebar-bg text-white" : "text-text-muted hover:text-text-strong",
                focusRing,
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <label className="relative flex min-w-[220px] flex-1 items-center">
          <span className="sr-only">Search by name or email</span>
          <Search aria-hidden className="pointer-events-none absolute left-3.5 size-4 text-text-subtle" />
          <input
            type="search"
            value={text}
            maxLength={120}
            onChange={(event) => setText(event.target.value)}
            placeholder="Search by name or email"
            className={cn("h-10 w-full rounded-full border border-line bg-panel pr-4 pl-10 text-sm text-text-strong placeholder:text-text-subtle", focusRing)}
          />
        </label>
        <label className="flex items-center">
          <span className="sr-only">Filter by status</span>
          <select
            value={status ?? ""}
            onChange={(event) => setStatus((event.target.value || undefined) as AccountStatus | undefined)}
            className={cn("h-10 rounded-full border border-line bg-panel px-4 text-sm text-text-strong", focusRing)}
          >
            {STATUSES.map((item) => (
              <option key={item.label} value={item.status ?? ""}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left leading-[normal]">
          <thead>
            <tr className="text-xs font-medium tracking-[0.06em] text-text-subtle uppercase">
              <th className="pb-2.5 font-medium">User</th>
              <th className="pb-2.5 font-medium">Role</th>
              <th className="pb-2.5 font-medium">Status</th>
              <th className="pb-2.5 font-medium">Joined</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((user) => (
              <tr
                key={user.id}
                onClick={() => router.push(`/admin/users/${user.id}`)}
                className="h-14 cursor-pointer border-t border-line text-sm text-text-body hover:bg-surface/60"
              >
                <td className="py-2 pr-4">
                  <Link href={`/admin/users/${user.id}`} className={cn("flex items-center gap-3 rounded-sm", focusRing)}>
                    <Avatar name={user.fullName} size={34} />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-[15px] font-medium text-text-strong">{user.fullName}</span>
                      <span className="truncate text-[13px] text-text-subtle">{user.email}</span>
                    </span>
                  </Link>
                </td>
                <td className="pr-4">{ROLE_LABEL[user.role]}</td>
                <td className="pr-4">
                  <StatusChip tone={ACCOUNT_STATUS[user.status].tone}>{ACCOUNT_STATUS[user.status].label}</StatusChip>
                </td>
                <td className="text-text-subtle">{formatDate(user.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.isPending ? <Spinner className="py-10" /> : null}
        {list.isError ? (
          <p role="alert" className="py-6 text-sm text-destructive">
            Could not load users. Reload the page.
          </p>
        ) : null}
        {!list.isPending && !list.isError && rows.length === 0 ? (
          <p className="py-6 text-sm text-text-muted">{q || role || status ? "No users match these filters." : "No users yet."}</p>
        ) : null}
      </div>
      {list.hasNextPage ? (
        <button
          type="button"
          onClick={() => list.fetchNextPage()}
          disabled={list.isFetchingNextPage}
          className={cn("mt-1 h-9 self-center rounded-full border border-black/30 px-4 text-[13px] font-medium text-text-strong hover:bg-black/4 disabled:opacity-60", focusRing)}
        >
          {list.isFetchingNextPage ? "Loading…" : "Load more"}
        </button>
      ) : null}
    </Panel>
  );
}
