"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { GARAGE_CONDITION_LABELS, RFQ_NEEDED_BY_LABELS, type GaragePost } from "@/schemas";
import { Footer, SiteNav } from "@/components/landing/sections";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { LOGIN_PATH } from "@/features/auth/paths";
import { useSession } from "@/features/auth/session";
import { ActionArrow, DetailGallery, DetailHeading, DetailPage, DetailText, detailActionClass, FactList } from "@/features/storefront/detail";
import { softFocus } from "@/features/storefront/soft";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useCloseGaragePost, useGaragePost, useMyGaragePost, useRecordGarageView, useReplyToGaragePost } from "./api";
import { daysLeft, PostFacts, postedAgo, PostStats, StatusChip } from "./parts";

type Side = "buyer" | "seller";

/** Each side has its own Garage (developer request, 1 Dec 2026). */
export const GARAGE_HOME: Record<Side, string> = { buyer: "/garage", seller: "/sell/garage" };

/**
 * /garage/[id], the BUYER side (30 Nov 2026). Anyone sees an open post. Its
 * buyer (signed in on the BUYER side only) sees it in every status, with
 * "Close post". The owner check is the API's: the buyer endpoint answers 404
 * for anyone else's post, and the page then shows the public view. Sellers
 * reply from their own page, /sell/garage/[id].
 */
export function GaragePostPage({ id }: { id: string }) {
  const buyer = useSession("buyer");
  const mine = useMyGaragePost(id);
  const owner = Boolean(buyer) && mine.isSuccess;
  const ownerPending = Boolean(buyer) && mine.isPending;
  const open = useGaragePost(id, !owner && !ownerPending);
  const post = owner ? mine.data : open.data;
  const loading = ownerPending || (!owner && open.isPending);
  const missing = !owner && open.error instanceof ApiError && open.error.status === 404;
  const back = owner ? { href: "/garage?tab=mine", label: "My posts" } : { href: GARAGE_HOME.buyer, label: "Garage" };

  return (
    <main className="flex flex-1 flex-col bg-white text-ink">
      <SiteNav side="buyer" current="Garage" />
      {post && !loading ? <PostView post={post} side="buyer" owner={owner} back={back} /> : <PostState back={back} loading={loading} missing={missing} />}
      <Footer side="buyer" soft />
    </main>
  );
}

/**
 * /sell/garage/[id], the SELLER side (1 Dec 2026): an open post with "I have
 * this part" (seller session only). Seller nav, footer and canvas page.
 */
export function SellerGaragePostPage({ id }: { id: string }) {
  const open = useGaragePost(id);
  const missing = open.error instanceof ApiError && open.error.status === 404;
  const back = { href: GARAGE_HOME.seller, label: "Garage" };
  // A signed-in seller's view counts on the board (once per seller, 12 Dec 2026).
  useRecordGarageView(id, open.isSuccess);
  return (
    <main className="flex flex-1 flex-col bg-canvas text-ink">
      <SiteNav side="seller" current="Garage" />
      {open.data ? <PostView post={open.data} side="seller" owner={false} back={back} /> : <PostState back={back} loading={open.isPending} missing={missing} />}
      <Footer side="seller" />
    </main>
  );
}

function PostState({ back, loading, missing }: { back: { href: string; label: string }; loading: boolean; missing: boolean }) {
  return (
    <div className="mx-auto w-full max-w-[1160px] px-4 pt-4 pb-24 font-ai sm:px-8 sm:pt-6">
      <Link href={back.href} className={cn("inline-flex items-center gap-1.5 rounded-sm text-sm text-ink-tertiary hover:text-ink", softFocus)}>
        <ArrowLeft aria-hidden className="size-4" />
        {back.label}
      </Link>
      {loading ? (
        <Spinner label="Loading the post" className="py-24" />
      ) : (
        <div className="flex flex-col items-center gap-4 py-24 text-center">
          <p className="font-ai-serif text-[24px] leading-[1.2] text-[#8b8d96]">{missing ? "This post is not available" : "Could not load this post"}</p>
          <p className="max-w-[420px] text-base text-ink-tertiary">
            {missing ? "It may have been closed by the buyer or expired." : "Please check your connection and try again."}
          </p>
        </div>
      )}
    </div>
  );
}

function PostView({ post, side, owner, back }: { post: GaragePost; side: Side; owner: boolean; back: { href: string; label: string } }) {
  const details = [
    ...(post.partNumber ? [{ label: "Part number", value: post.partNumber }] : []),
    ...(post.fitment ? [{ label: "Fits", value: post.fitment }] : []),
    { label: "Condition", value: GARAGE_CONDITION_LABELS[post.condition] },
    { label: "Quantity", value: post.quantity.toLocaleString("en-US") },
  ];
  const delivery = [
    { label: "Needed by", value: RFQ_NEEDED_BY_LABELS[post.neededBy] },
    { label: "Deliver to", value: `${post.deliveryCity}, ${post.deliveryCountryName}` },
  ];
  const action =
    side === "seller" ? (
      post.status === "open" ? <SellerPanel post={post} /> : null
    ) : owner ? (
      <OwnerPanel post={post} />
    ) : (
      <p className="text-sm text-ink-tertiary">
        Have this part?{" "}
        <Link href={`${GARAGE_HOME.seller}/${post.id}`} className={cn("rounded-sm text-ink underline", softFocus)}>
          Reply from the seller Garage
        </Link>
      </p>
    );

  return (
    <DetailPage back={back} gallery={<DetailGallery name={post.partName} urls={post.photoUrls} fit="photo" privateLinks />}>
      <div className="flex flex-col gap-7">
        <DetailHeading
          eyebrow={
            <>
              <span>Wanted · {post.reference}</span>
              {owner ? <StatusChip status={post.status} onPhoto={false} /> : null}
            </>
          }
          title={post.partName}
          meta={`Posted by ${post.buyerFirstName} · ${post.deliveryCity}, ${post.deliveryCountryName} · ${postedAgo(post.createdAt)}`}
        />
        {post.caption ? <p className="text-[17px] leading-snug break-words text-ink">{post.caption}</p> : null}
        {/* Facts and activity as icons, as on the board (developer request, 12 Dec 2026). */}
        <div className="flex flex-col gap-4">
          <PostFacts post={post} />
          <PostStats post={post} link={`${GARAGE_HOME[side]}/${post.id}`} />
        </div>
        {action}
      </div>

      {post.note ? <DetailText>{post.note}</DetailText> : null}
      <FactList title="Part details" rows={details} />
      <FactList title="Delivery" rows={delivery} />
    </DetailPage>
  );
}

function OwnerPanel({ post }: { post: GaragePost }) {
  const close = useCloseGaragePost();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);

  if (post.status !== "open") {
    const when = post.closedAt ? new Date(post.closedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null;
    const text =
      post.status === "closed"
        ? `You closed this post${when ? ` on ${when}` : ""}.`
        : post.status === "expired"
          ? `This post expired${when ? ` on ${when}` : ""}. Post the part again if you still need it.`
          : "Muhrak removed this post.";
    return <p className="text-[15px] text-ink-secondary">{text}</p>;
  }

  const days = daysLeft(post.expiresAt);

  async function confirmClose() {
    try {
      await close.mutateAsync(post.id);
      toast.success("Post closed", "Sellers can no longer see it.");
      setConfirming(false);
    } catch (error) {
      toast.error("Could not close the post", error instanceof ApiError ? error.message : "Please try again.");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-tertiary">
        Your post is open for {days === 1 ? "1 more day" : `${days} more days`}. Close it once you’ve found the part.
      </p>
      {confirming ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm font-medium">Close this post? It leaves the Garage and can’t be opened again.</p>
          <div className="flex max-w-[420px] gap-3">
            <button type="button" onClick={() => setConfirming(false)} className={cn("flex-1 rounded-full border border-black/25 px-5 py-3 text-sm font-medium text-ink-secondary hover:bg-black/4", softFocus)}>
              Keep it open
            </button>
            <button
              type="button"
              onClick={() => void confirmClose()}
              disabled={close.isPending}
              className={cn("flex-1 rounded-full bg-ink px-5 py-3 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60", softFocus)}
            >
              {close.isPending ? "Closing…" : "Close post"}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className={cn("inline-flex h-12 items-center self-start rounded-full border border-black/25 px-7 text-[15px] font-medium text-ink hover:bg-black/4", softFocus)}
        >
          Close post
        </button>
      )}
    </div>
  );
}

/**
 * For sellers (30 Nov 2026): "I have this part". Uses the SELLER session only:
 * a seller who is not signed in goes to the seller login and comes back here.
 * The reply opens the seller's Messages with the request card (the post's
 * details and photos) in the chat, then it is the usual quote and order flow.
 */
function SellerPanel({ post }: { post: GaragePost }) {
  const seller = useSession("seller");
  const reply = useReplyToGaragePost();
  const router = useRouter();
  const [problem, setProblem] = useState<{ message: string; verify: boolean } | null>(null);
  const here = `${GARAGE_HOME.seller}/${post.id}`;

  async function onReply() {
    setProblem(null);
    try {
      const rfq = await reply.mutateAsync(post.id);
      router.push(`/seller/messages?rfq=${encodeURIComponent(rfq.id)}`);
    } catch (error) {
      const api = error instanceof ApiError ? error : null;
      setProblem({ message: api?.message ?? "Could not send your reply. Please try again.", verify: api?.status === 403 && /verif/i.test(api.message) });
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {seller ? (
        <button type="button" onClick={() => void onReply()} disabled={reply.isPending} className={detailActionClass}>
          {reply.isPending ? "Opening chat…" : "I have this part"}
          <ActionArrow />
        </button>
      ) : (
        <Link href={`${LOGIN_PATH.seller}?next=${encodeURIComponent(here)}`} className={detailActionClass}>
          I have this part
          <ActionArrow />
        </Link>
      )}
      <p className="text-sm text-ink-tertiary">For verified Muhrak sellers. You write your first message to {post.buyerFirstName} in Messages; nothing is sent until you do.</p>
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem.message}{" "}
          {problem.verify ? (
            <Link href="/seller/verification" className="font-medium underline">
              Go to verification
            </Link>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
