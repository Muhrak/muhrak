"use client";

import { Eye, MessageCircle, Package, Plus } from "lucide-react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { GARAGE_LIMITS, GARAGE_POST_DAYS, type GaragePostCard } from "@/schemas";
import { Footer, SiteNav } from "@/components/landing/sections";
import { Spinner } from "@/components/ui/spinner";
import { LOGIN_PATH } from "@/features/auth/paths";
import { useSession } from "@/features/auth/session";
import { Chip, softFocus, SoftHero } from "@/features/storefront/soft";
import { cn } from "@/lib/utils";
import { useGarageBoard, useMyGaragePosts } from "./api";
import { PostCardView } from "./parts";

/**
 * /garage (developer request, 30 Nov 2026): the BUYER Garage, its own section
 * of the site, like Sellers. A buyer who could not find a part posts it here;
 * anyone can browse the open posts. Signed-in buyers also get "My posts"
 * (every status). Sellers have their own Garage at /sell/garage (developer
 * request, 1 Dec 2026), where they reply.
 * The tab lives in the URL (?tab=mine), so Back and shared links work.
 */

export const NEW_POST_PATH = "/garage/new";

export const postButton = cn(
  "inline-flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-[15px] font-medium text-white transition-opacity hover:opacity-90",
  softFocus,
);

export function GarageBoard() {
  const router = useRouter();
  const params = useSearchParams();
  const buyer = useSession("buyer");
  const mine = params.get("tab") === "mine" && Boolean(buyer);
  const newPostHref = buyer ? NEW_POST_PATH : `${LOGIN_PATH.buyer}?next=${encodeURIComponent(NEW_POST_PATH)}`;

  return (
    <main className="flex flex-1 flex-col bg-white text-ink">
      <SoftHero>
        <SiteNav side="buyer" current="Garage" />
        <div className="mx-auto flex w-full max-w-[760px] flex-col items-center px-4 pt-14 pb-16 text-center font-ai lg:pt-24 lg:pb-24">
          <h1 className="text-[30px] leading-[1.15] font-medium tracking-[-0.03em] text-ink sm:text-[36px]">Garage</h1>
          <p className="mt-3 max-w-[520px] text-base leading-normal text-ink-tertiary">
            Can’t find a part on Muhrak? Post a photo and the details here. Sellers who have it will reply to you through Muhrak.
          </p>
          {/* Phones: the button here (the side panel sits under the feed); wide screens: in the side panel. */}
          <Link href={newPostHref} className={cn(postButton, "mt-8 lg:hidden")}>
            <Plus aria-hidden className="size-[18px]" />
            Post a part
          </Link>
        </div>
      </SoftHero>

      {/* A forum-style feed with a side panel on wide screens (developer request, 12 Dec 2026). */}
      <section aria-label="Garage posts" className="mx-auto w-full max-w-[1120px] px-4 pt-10 pb-24 font-ai sm:px-8 lg:pb-[120px]">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0">
            {buyer ? (
              <nav aria-label="Posts" className="flex gap-2">
                <Chip active={!mine} onClick={() => router.push("/garage", { scroll: false })}>
                  All posts
                </Chip>
                <Chip active={mine} onClick={() => router.push("/garage?tab=mine", { scroll: false })}>
                  My posts
                </Chip>
              </nav>
            ) : null}
            <div className={buyer ? "mt-6" : undefined}>{mine ? <MyPosts /> : <AllPosts />}</div>
          </div>
          <GarageRail>
            <p>
              Posts stay open for {GARAGE_POST_DAYS} days, or until the buyer closes them. Only the buyer’s first name and city are shown; sellers reply in
              Muhrak Messages.
            </p>
            <Link href={newPostHref} className={cn(postButton, "mt-1 hidden h-11 justify-center lg:inline-flex")}>
              <Plus aria-hidden className="size-[18px]" />
              Post a part
            </Link>
          </GarageRail>
        </div>
      </section>

      <Footer side="buyer" soft />
    </main>
  );
}

export function AllPosts({ basePath = "/garage" }: { basePath?: string }) {
  const board = useGarageBoard();
  const items = board.data?.pages.flatMap((page) => page.items) ?? [];
  if (board.isPending) return <Spinner label="Loading posts" className="py-20" />;
  if (board.isError) return <LoadError />;
  if (items.length === 0) {
    return <Empty title="No posts yet" text="When buyers post parts they can’t find, they appear here." />;
  }
  return <Grid items={items} basePath={basePath} more={board.hasNextPage} loadingMore={board.isFetchingNextPage} onMore={() => void board.fetchNextPage()} />;
}

function MyPosts() {
  const posts = useMyGaragePosts();
  const pages = posts.data?.pages ?? [];
  const items = pages.flatMap((page) => page.items);
  const openCount = pages[0]?.openCount ?? 0;
  if (posts.isPending) return <Spinner label="Loading your posts" className="py-20" />;
  if (posts.isError) return <LoadError />;
  if (items.length === 0) {
    return <Empty title="You haven’t posted a part yet" text={`A post stays open for ${GARAGE_POST_DAYS} days, or until you close it.`} />;
  }
  return (
    <>
      <p className="mb-6 text-sm text-ink-tertiary">
        {openCount} of {GARAGE_LIMITS.maxOpenPerBuyer} open posts. Posts stay open for {GARAGE_POST_DAYS} days.
      </p>
      <Grid items={items} showStatus more={posts.hasNextPage} loadingMore={posts.isFetchingNextPage} onMore={() => void posts.fetchNextPage()} />
    </>
  );
}

/**
 * The side panel (12 Dec 2026): what the Garage is and how the counts work;
 * under the feed on phones. `children`: the side's own text and action.
 */
export function GarageRail({ children }: { children: ReactNode }) {
  return (
    <aside className="flex flex-col gap-4 self-start rounded-[20px] bg-black/[0.035] p-5 text-[14px] leading-relaxed text-ink-secondary lg:sticky lg:top-6">
      <h2 className="text-[13px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">About the Garage</h2>
      {children}
      <ul className="flex flex-col gap-2 border-t border-black/[0.07] pt-4 text-[13px]">
        <li className="flex items-center gap-2">
          <Eye aria-hidden className="size-4 text-ink-tertiary" strokeWidth={1.9} /> Sellers who viewed the post
        </li>
        <li className="flex items-center gap-2">
          <MessageCircle aria-hidden className="size-4 text-ink-tertiary" strokeWidth={1.9} /> Sellers who replied in Messages
        </li>
        <li className="flex items-center gap-2">
          <Package aria-hidden className="size-4 text-ink-tertiary" strokeWidth={1.9} /> Pieces needed
        </li>
      </ul>
    </aside>
  );
}

function Grid({
  items,
  basePath = "/garage",
  showStatus = false,
  more,
  loadingMore,
  onMore,
}: {
  items: GaragePostCard[];
  basePath?: string;
  showStatus?: boolean;
  more: boolean;
  loadingMore: boolean;
  onMore: () => void;
}) {
  return (
    <>
      <ul className="-mx-4 flex flex-col divide-y divide-black/[0.07] sm:-mx-5">
        {items.map((post) => (
          <li key={post.id} className="py-1.5">
            <PostCardView post={post} showStatus={showStatus} basePath={basePath} />
          </li>
        ))}
      </ul>
      {more ? (
        <div className="mt-12 flex justify-center">
          <Chip onClick={onMore}>{loadingMore ? "Loading…" : "Show more"}</Chip>
        </div>
      ) : null}
    </>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col items-center gap-4 py-20 text-center">
      <p className="font-ai-serif text-[24px] leading-[1.2] text-[#8b8d96]">{title}</p>
      <p className="max-w-[420px] text-base text-ink-tertiary">{text}</p>
    </div>
  );
}

function LoadError() {
  return (
    <p role="alert" className="py-20 text-center text-sm text-destructive">
      Could not load posts. Please try again.
    </p>
  );
}
