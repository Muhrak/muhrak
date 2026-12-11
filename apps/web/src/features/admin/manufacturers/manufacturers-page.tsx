"use client";

import { EyeOff, Plus, Search, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { AdminPageHeader } from "../page-header";
import { Avatar, focusRing, formatDate, Panel } from "../sellers/parts";
import { useManufacturerList } from "./api";

/**
 * Admin "Manufacturers" (11 Dec 2026): manufacturers Muhrak lists and
 * manages itself, with no account of their own (first the old muhrak.com
 * data). Buyers see them under Manufacturers like any other; they cannot
 * chat with them or send inquiries. Add one by hand or import a batch.
 */
export function ManufacturersPage() {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const router = useRouter();
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(text.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [text]);
  const list = useManufacturerList(q, page);
  const data = list.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <>
      <AdminPageHeader title="Manufacturers" description="Manufacturers Muhrak lists itself. They have no account: you add and edit them here.">
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/manufacturers/import" className={cn(secondaryButton, focusRing)}>
            <Upload aria-hidden className="size-4" />
            Import
          </Link>
          <Link href="/admin/manufacturers/new" className={cn(primaryButton, focusRing)}>
            <Plus aria-hidden className="size-4" />
            Add manufacturer
          </Link>
        </div>
      </AdminPageHeader>
      <Panel label="All manufacturers" className="gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="flex-1 text-xl leading-[normal] font-medium text-text-strong">
            All manufacturers{data ? <span className="ml-2 text-[15px] font-normal text-text-subtle">{data.total}</span> : null}
          </h2>
          <label className="relative flex min-w-[240px] items-center">
            <span className="sr-only">Search by name or brand</span>
            <Search aria-hidden className="pointer-events-none absolute left-3.5 size-4 text-text-subtle" />
            <input
              type="search"
              value={text}
              maxLength={120}
              onChange={(event) => setText(event.target.value)}
              placeholder="Search by name or brand"
              className={cn("h-10 w-full rounded-full border border-line bg-panel pr-4 pl-10 text-sm text-text-strong placeholder:text-text-subtle", focusRing)}
            />
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left leading-[normal]">
            <thead>
              <tr className="text-xs font-medium tracking-[0.06em] text-text-subtle uppercase">
                <th className="pb-2.5 font-medium">Manufacturer</th>
                <th className="pb-2.5 font-medium">Website</th>
                <th className="pb-2.5 text-right font-medium">Live products</th>
                <th className="pb-2.5 pl-6 font-medium">Source</th>
                <th className="pb-2.5 font-medium">Added</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((item) => (
                <tr
                  key={item.id}
                  onClick={() => router.push(`/admin/manufacturers/${item.id}`)}
                  className="h-14 cursor-pointer border-t border-line text-sm text-text-body hover:bg-surface/60"
                >
                  <td className="py-2 pr-4">
                    <Link href={`/admin/manufacturers/${item.id}`} className={cn("flex items-center gap-3 rounded-sm", focusRing)}>
                      {item.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- public logo from storage
                        <img src={item.logoUrl} alt="" className="size-[34px] shrink-0 rounded-full border border-line bg-white object-contain p-0.5" />
                      ) : (
                        <Avatar name={item.companyName} size={34} />
                      )}
                      <span className="truncate text-[15px] font-medium text-text-strong">{item.companyName}</span>
                      {item.hidden ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[12px] text-text-muted">
                          <EyeOff aria-hidden className="size-3" /> Hidden
                        </span>
                      ) : null}
                    </Link>
                  </td>
                  <td className="max-w-[220px] truncate pr-4 text-text-muted">{item.website ? hostOf(item.website) : <NotAvailable />}</td>
                  <td className="pr-4 text-right tabular-nums">{item.liveProducts}</td>
                  <td className="pl-6 text-text-muted">{item.importKey ? "Imported" : "Added by hand"}</td>
                  <td className="text-text-subtle">{formatDate(item.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.isPending ? <Spinner className="py-10" /> : null}
          {list.isError ? (
            <p role="alert" className="py-6 text-sm text-destructive">
              Could not load manufacturers. Reload the page.
            </p>
          ) : null}
          {data && data.items.length === 0 ? <p className="py-6 text-sm text-text-muted">{q ? "No manufacturer matches that." : "No manufacturers yet. Add one, or import a batch."}</p> : null}
        </div>
        {pages > 1 ? (
          <div className="flex items-center justify-center gap-3 text-sm text-text-muted">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className={cn(pagerButton, focusRing)}>
              Previous
            </button>
            <span>
              Page {page} of {pages}
            </span>
            <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className={cn(pagerButton, focusRing)}>
              Next
            </button>
          </div>
        ) : null}
      </Panel>
    </>
  );
}

export function NotAvailable() {
  return <span className="text-text-subtle italic">Not available</span>;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export const primaryButton = "inline-flex h-10 items-center gap-2 rounded-full bg-sidebar-bg px-4 text-[14px] font-medium text-white hover:opacity-90 disabled:opacity-60";
export const secondaryButton = "inline-flex h-10 items-center gap-2 rounded-full border border-black/25 bg-panel px-4 text-[14px] font-medium text-text-strong hover:bg-black/4 disabled:opacity-60";
const pagerButton = "h-9 rounded-full border border-black/25 px-4 text-[13px] font-medium text-text-strong hover:bg-black/4 disabled:opacity-40";
