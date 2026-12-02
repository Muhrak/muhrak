"use client";

import { GARAGE_STATUS_LABELS, type AdminGarageView, type GaragePostStatus } from "@/schemas";
import { ImageOff, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { focusRing, formatDate, Panel, StatusChip, type Tone } from "../sellers/parts";
import { useGarageList } from "./api";

/**
 * Admin "Garage" (2 Dec 2026, Day 15): every post buyers made on /garage, so
 * an admin can take down spam, scams or abuse at once (post page: Remove).
 */

export const GARAGE_STATUS_TONE: Record<GaragePostStatus, Tone> = {
  open: "success",
  closed: "neutral",
  expired: "neutral",
  removed: "danger",
};

const VIEWS: { label: string; view: AdminGarageView }[] = [
  { label: "On the board", view: "open" },
  { label: "Removed", view: "removed" },
  { label: "All", view: "all" },
];

export function GaragePage() {
  const [view, setView] = useState<AdminGarageView>("open");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const router = useRouter();
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const list = useGarageList(view, q);
  const rows = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <>
      <div className="flex flex-col gap-2 leading-[normal]">
        <h1 className="text-[28px] font-medium tracking-[-0.02em] text-text-strong sm:text-[40px]">Garage</h1>
        <p className="text-base text-text-muted">Parts buyers posted because they could not find them. Remove anything that breaks the rules.</p>
      </div>

      <Panel label="Garage posts" className="gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="flex-1 text-xl leading-[normal] font-medium text-text-strong">Posts</h2>
          <div role="tablist" aria-label="Filter posts" className="flex flex-wrap gap-1 rounded-full bg-surface p-1">
            {VIEWS.map((item) => (
              <button
                key={item.view}
                type="button"
                role="tab"
                aria-selected={view === item.view}
                onClick={() => setView(item.view)}
                className={cn("rounded-full px-3.5 py-1.5 text-[13px] font-medium", view === item.view ? "bg-sidebar-bg text-white" : "text-text-muted hover:text-text-strong", focusRing)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <label className="relative flex items-center">
          <span className="sr-only">Search posts</span>
          <Search aria-hidden className="pointer-events-none absolute left-3.5 size-4 text-text-subtle" />
          <input
            type="search"
            value={text}
            maxLength={120}
            onChange={(event) => setText(event.target.value)}
            placeholder="Post number (GP-1001) or part name"
            className={cn("h-10 w-full rounded-full border border-line bg-panel pr-4 pl-10 text-sm text-text-strong placeholder:text-text-subtle", focusRing)}
          />
        </label>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left leading-[normal]">
            <thead>
              <tr className="text-xs font-medium tracking-[0.06em] text-text-subtle uppercase">
                <th className="pb-2.5 font-medium">Post</th>
                <th className="pb-2.5 font-medium">Buyer</th>
                <th className="pb-2.5 font-medium">Deliver to</th>
                <th className="pb-2.5 pl-2 font-medium">Status</th>
                <th className="pb-2.5 font-medium">Posted</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((post) => (
                <tr key={post.id} onClick={() => router.push(`/admin/garage/${post.id}`)} className="h-16 cursor-pointer border-t border-line text-sm text-text-body hover:bg-surface/60">
                  <td className="py-2 pr-4">
                    <Link href={`/admin/garage/${post.id}`} className={cn("flex items-center gap-3 rounded-sm", focusRing)}>
                      <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-surface">
                        {post.photoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element -- private photo through a short-lived link
                          <img src={post.photoUrl} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />
                        ) : (
                          <ImageOff aria-hidden className="size-4 text-text-subtle" />
                        )}
                      </span>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="max-w-[260px] truncate font-medium text-text-strong">{post.partName}</span>
                        <span className="text-xs text-text-subtle">
                          {post.reference} · Qty {post.quantity.toLocaleString("en-US")}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="max-w-[180px] truncate pr-4">{post.buyer.name}</td>
                  <td className="max-w-[180px] truncate pr-4">
                    {post.deliveryCity}, {post.deliveryCountryName}
                  </td>
                  <td className="pr-4 pl-2">
                    <StatusChip tone={GARAGE_STATUS_TONE[post.status]}>{GARAGE_STATUS_LABELS[post.status]}</StatusChip>
                  </td>
                  <td className="whitespace-nowrap text-text-subtle">{formatDate(post.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.isPending ? <Spinner className="py-10" /> : null}
          {list.isError ? (
            <p role="alert" className="py-6 text-sm text-destructive">
              Could not load posts. Reload the page.
            </p>
          ) : null}
          {!list.isPending && !list.isError && rows.length === 0 ? (
            <p className="py-6 text-sm text-text-muted">{q ? "No posts match this search." : view === "removed" ? "No posts removed." : "No posts here yet."}</p>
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
    </>
  );
}
