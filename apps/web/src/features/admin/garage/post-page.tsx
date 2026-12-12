"use client";

import { InlineAlert } from "@/components/ui/alert";
import { GARAGE_CONDITION_LABELS, GARAGE_STATUS_LABELS, RFQ_NEEDED_BY_LABELS, type AdminGaragePost } from "@/schemas";
import { ArrowLeft, ImageOff } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { PageLoader } from "@/components/ui/logo-loader";
import { useToast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "../confirm-dialog";
import { formatDateTime } from "../orders/parts";
import { focusRing, Panel, StatusChip } from "../sellers/parts";
import { useGaragePostDetail, useRemoveGaragePost } from "./api";
import { GARAGE_STATUS_TONE } from "./garage-page";
import { GARAGE_STATUS_ICONS } from "@/features/garage/parts";

/** One Garage post for the admin: photos, details, the buyer, and Remove (open posts). */
export function GaragePostPage({ postId }: { postId: string }) {
  const detail = useGaragePostDetail(postId);
  return (
    <>
      <Link href="/admin/garage" className={cn("flex w-fit items-center gap-1.5 rounded-sm text-sm font-medium text-text-muted hover:text-text-strong", focusRing)}>
        <ArrowLeft aria-hidden className="size-4" />
        Garage
      </Link>
      {detail.isPending ? (
        <PageLoader />
      ) : detail.isError ? (
        <InlineAlert tone="error" size="sm" title={detail.error instanceof ApiError && detail.error.status === 404 ? "This post does not exist." : "Could not load this post. Reload the page."} />
      ) : (
        <PostView post={detail.data} />
      )}
    </>
  );
}

function PostView({ post }: { post: AdminGaragePost }) {
  const [removing, setRemoving] = useState(false);
  const remove = useRemoveGaragePost(post.id);
  const toast = useToast();

  return (
    <>
      <div className="flex flex-col gap-1.5 leading-[normal]">
        <h1 className="text-[26px] font-medium tracking-[-0.02em] break-words text-text-strong sm:text-[32px]">{post.partName}</h1>
        <div className="flex flex-wrap items-center gap-2 text-[15px] text-text-muted">
          <StatusChip tone={GARAGE_STATUS_TONE[post.status]} icon={GARAGE_STATUS_ICONS[post.status]}>{GARAGE_STATUS_LABELS[post.status]}</StatusChip>
          <span>{post.reference}</span>
          <span aria-hidden>·</span>
          <span>Posted {formatDateTime(post.createdAt)}</span>
        </div>
      </div>

      {post.removal ? (
        <section aria-label="Removal" className="flex flex-col gap-1.5 rounded-[24px] border border-destructive/30 bg-destructive/6 px-5 py-5 sm:px-[26px]">
          <h2 className="text-lg font-medium text-text-strong">Removed by {post.removal.by}</h2>
          <p className="text-[13px] text-text-muted">{formatDateTime(post.removal.at)}</p>
          <p className="text-sm leading-[1.45] break-words whitespace-pre-line text-text-body">{post.removal.reason}</p>
        </section>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
        <Panel label="Photos and details" className="gap-4">
          {post.photoUrls.length > 0 ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {post.photoUrls.map((url, index) => (
                <li key={url}>
                  <a href={url} target="_blank" rel="noreferrer noopener" className={cn("block aspect-square overflow-hidden rounded-[14px] bg-surface", focusRing)}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- private photo through a short-lived link */}
                    <img src={url} alt={`Photo ${index + 1}`} referrerPolicy="no-referrer" className="size-full object-cover" />
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-2 text-sm text-text-muted">
              <ImageOff aria-hidden className="size-4" /> No photo could be linked.
            </p>
          )}
          <div className="flex flex-col">
            <Fact label="Part number">{post.partNumber ?? "–"}</Fact>
            <Fact label="Fits">{post.fitment ?? "–"}</Fact>
            <Fact label="Quantity">{post.quantity.toLocaleString("en-US")}</Fact>
            <Fact label="Condition">{GARAGE_CONDITION_LABELS[post.condition]}</Fact>
            <Fact label="Needed by">{RFQ_NEEDED_BY_LABELS[post.neededBy]}</Fact>
            <Fact label="Deliver to">
              {post.deliveryCity}, {post.deliveryCountryName}
            </Fact>
            <Fact label="Open until">{formatDateTime(post.expiresAt)}</Fact>
          </div>
          {post.caption ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-[13px] text-text-muted">Caption</p>
              <p className="text-sm leading-[1.45] break-words text-text-body">{post.caption}</p>
            </div>
          ) : null}
          {post.note ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-[13px] text-text-muted">Details from the buyer</p>
              <p className="text-sm leading-[1.45] break-words whitespace-pre-line text-text-body">{post.note}</p>
            </div>
          ) : null}
        </Panel>

        <div className="flex flex-col gap-5">
          <Panel label="Buyer" className="gap-1">
            <h2 className="text-lg font-medium text-text-strong">Buyer</h2>
            <Fact label="Name">
              <Link href={`/admin/users/${post.buyer.id}`} className={cn("rounded-sm underline", focusRing)}>
                {post.buyer.name}
              </Link>
            </Fact>
            <Fact label="Email">{post.buyer.email}</Fact>
          </Panel>

          {post.status === "open" ? (
            <Panel label="Remove post" className="gap-3">
              <div className="flex flex-col gap-1 leading-[normal]">
                <h2 className="text-lg font-medium text-text-strong">Remove this post</h2>
                <p className="text-[13px] text-text-subtle">
                  For spam, scams, abuse or anything against the rules. It leaves the Garage at once and sellers can no longer reply. The buyer is emailed your
                  reason.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  remove.reset();
                  setRemoving(true);
                }}
                className={cn("h-10 w-fit rounded-full border-[1.5px] border-destructive px-5 text-sm font-medium text-destructive hover:bg-destructive/8", focusRing)}
              >
                Remove post
              </button>
            </Panel>
          ) : null}
        </div>
      </div>

      {removing ? (
        <ConfirmDialog
          title={`Remove ${post.reference}?`}
          summary={`The post leaves the Garage at once and sellers can no longer reply. ${post.buyer.name} is emailed your reason. The post is kept for the record.`}
          reasonLabel="Reason (the buyer sees this)"
          reasonMin={10}
          reasonMax={500}
          confirmLabel="Remove post"
          danger
          pending={remove.isPending}
          error={remove.error}
          onClose={() => setRemoving(false)}
          onConfirm={(input, done) =>
            remove.mutate(input, {
              onSuccess: () => {
                setRemoving(false);
                toast.success("Post removed.");
              },
              onError: done.failed,
            })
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
