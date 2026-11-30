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
import { softCard, softFocus } from "@/features/storefront/soft";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useCloseGaragePost, useGaragePost, useMyGaragePost, useReplyToGaragePost } from "./api";
import { daysLeft, PostPhoto, postedAgo, StatusChip } from "./parts";

/**
 * /garage/[id] (30 Nov 2026). Anyone sees an open post. Its buyer (signed in
 * on the BUYER side only) sees it in every status, with "Close post". The
 * owner check is the API's: the buyer endpoint answers 404 for anyone
 * else's post, and the page then shows the public view.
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

  return (
    <main className="flex flex-1 flex-col bg-white text-ink">
      <SiteNav side="buyer" current="Garage" />
      <div className="mx-auto w-full max-w-[1160px] px-4 pt-6 pb-24 font-ai sm:px-8 sm:pt-10">
        <Link href={owner ? "/garage?tab=mine" : "/garage"} className={cn("inline-flex items-center gap-1.5 rounded-sm text-sm text-ink-tertiary hover:text-ink", softFocus)}>
          <ArrowLeft aria-hidden className="size-4" />
          {owner ? "My posts" : "Garage"}
        </Link>
        {loading ? (
          <Spinner label="Loading the post" className="py-24" />
        ) : post ? (
          <PostView post={post} owner={owner} />
        ) : (
          <div className="flex flex-col items-center gap-4 py-24 text-center">
            <p className="font-ai-serif text-[24px] leading-[1.2] text-[#8b8d96]">{missing ? "This post is not available" : "Could not load this post"}</p>
            <p className="max-w-[420px] text-base text-ink-tertiary">
              {missing ? "It may have been closed by the buyer or expired." : "Please check your connection and try again."}
            </p>
          </div>
        )}
      </div>
      <Footer side="buyer" soft />
    </main>
  );
}

function PostView({ post, owner }: { post: GaragePost; owner: boolean }) {
  const [shown, setShown] = useState(0);
  const photos = post.photoUrls.length > 0 ? post.photoUrls : [null];
  const current = photos[Math.min(shown, photos.length - 1)] ?? null;
  const rows: { label: string; value: string }[] = [
    ...(post.partNumber ? [{ label: "Part number", value: post.partNumber }] : []),
    ...(post.fitment ? [{ label: "Fits", value: post.fitment }] : []),
    { label: "Quantity", value: post.quantity.toLocaleString("en-US") },
    { label: "Condition", value: GARAGE_CONDITION_LABELS[post.condition] },
    { label: "Needed by", value: RFQ_NEEDED_BY_LABELS[post.neededBy] },
    { label: "Deliver to", value: `${post.deliveryCity}, ${post.deliveryCountryName}` },
  ];

  return (
    <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-10">
      <div className="flex min-w-0 flex-col gap-3">
        <PostPhoto src={current} alt={post.partName} className="aspect-[4/3] w-full rounded-[24px]" />
        {photos.length > 1 ? (
          <div className="flex gap-3">
            {photos.map((url, index) => (
              <button
                key={url ?? index}
                type="button"
                onClick={() => setShown(index)}
                aria-label={`Photo ${index + 1}`}
                aria-pressed={index === shown}
                className={cn("size-[72px] shrink-0 overflow-hidden rounded-[14px] ring-2 ring-transparent", index === shown && "ring-ink", softFocus)}
              >
                <PostPhoto src={url} alt="" className="size-full" />
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-[13px] text-ink-tertiary">
            <span>{post.reference}</span>
            {owner ? <StatusChip status={post.status} /> : null}
          </div>
          <h1 className="text-[26px] leading-[1.15] font-medium tracking-[-0.02em] break-words sm:text-[30px]">{post.partName}</h1>
          <p className="text-sm text-ink-tertiary">
            Posted by {post.buyerFirstName} {postedAgo(post.createdAt)}
          </p>
        </div>

        <dl className={cn("flex flex-col px-5 py-1.5", softCard, "rounded-[20px]")}>
          {rows.map((row, index) => (
            <div key={row.label} className={cn("flex items-start gap-3 py-3 leading-[normal]", index > 0 && "border-t border-black/8")}>
              <dt className="w-[110px] shrink-0 text-sm text-ink-tertiary">{row.label}</dt>
              <dd className="min-w-0 flex-1 text-[15px] font-medium break-words">{row.value}</dd>
            </div>
          ))}
        </dl>

        {post.note ? (
          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-medium">More details</h2>
            <p className="text-[15px] leading-normal whitespace-pre-line break-words text-ink-secondary">{post.note}</p>
          </div>
        ) : null}

        {owner ? <OwnerPanel post={post} /> : post.status === "open" ? <SellerPanel post={post} /> : null}
      </div>
    </div>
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
    return <p className="rounded-[16px] bg-black/[0.035] px-4 py-3.5 text-sm text-ink-secondary">{text}</p>;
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
    <div className="flex flex-col gap-3 rounded-[16px] bg-black/[0.035] px-4 py-4">
      <p className="text-sm text-ink-secondary">
        Your post is open for {days === 1 ? "1 more day" : `${days} more days`}. Close it once you’ve found the part.
      </p>
      {confirming ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm font-medium">Close this post? It leaves the Garage and can’t be opened again.</p>
          <div className="flex gap-3">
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
          className={cn("self-start rounded-full border border-black/25 px-5 py-2.5 text-sm font-medium text-ink hover:bg-black/4", softFocus)}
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
  const here = `/garage/${post.id}`;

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

  const button = cn(
    "inline-flex h-12 items-center justify-center rounded-full bg-ink px-6 text-[15px] font-medium text-white hover:opacity-90 disabled:opacity-60",
    softFocus,
  );

  return (
    <div className="flex flex-col gap-3 rounded-[16px] bg-black/[0.035] px-4 py-4">
      <div className="flex flex-col gap-1">
        <p className="text-[15px] font-medium">Have this part?</p>
        <p className="text-sm text-ink-secondary">
          Reply to {post.buyerFirstName} and send your quote in chat. Verified Muhrak sellers only.
        </p>
      </div>
      {seller ? (
        <button type="button" onClick={() => void onReply()} disabled={reply.isPending} className={cn(button, "self-start")}>
          {reply.isPending ? "Opening chat…" : "I have this part"}
        </button>
      ) : (
        <Link href={`${LOGIN_PATH.seller}?next=${encodeURIComponent(here)}`} className={cn(button, "self-start")}>
          I have this part
        </Link>
      )}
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
