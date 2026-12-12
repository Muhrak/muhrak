"use client";

import { Plus } from "lucide-react";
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

  return (
    <main className="flex flex-1 flex-col bg-white text-ink">
      <SoftHero>
        <SiteNav side="buyer" current="Garage" />
        <div className="mx-auto flex w-full max-w-[760px] flex-col items-center px-4 pt-14 pb-16 text-center font-ai lg:pt-24 lg:pb-24">
          <h1 className="text-[30px] leading-[1.15] font-medium tracking-[-0.03em] text-ink sm:text-[36px]">Garage</h1>
          <p className="mt-3 max-w-[520px] text-base leading-normal text-ink-tertiary">
            Can’t find a part on Muhrak? Post a photo and the details here. Sellers who have it will reply to you through Muhrak.
          </p>
          <Link
            href={buyer ? NEW_POST_PATH : `${LOGIN_PATH.buyer}?next=${encodeURIComponent(NEW_POST_PATH)}`}
            className={cn(postButton, "mt-8")}
          >
            <Plus aria-hidden className="size-[18px]" />
            Post a part
          </Link>
        </div>
      </SoftHero>

      <section aria-label="Garage posts" className="mx-auto flex w-full max-w-[1320px] flex-col px-4 pt-10 pb-24 font-ai sm:px-8 lg:pb-[120px]">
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
        <div className={buyer ? "mt-8" : undefined}>{mine ? <MyPosts /> : <AllPosts />}</div>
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
      <ul className="grid grid-cols-1 gap-x-4 gap-y-8 min-[480px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {items.map((post) => (
          <li key={post.id}>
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
