"use client";

import Link from "next/link";
import { Icon } from "@/components/layout/icon";
import { useCurrentUser } from "@/features/auth/hooks";
import { useProductsPreview } from "@/features/catalog/api";
import { priceLabel, ProductStatusChip } from "@/features/catalog/parts";
import { useSellerRfqsPreview } from "@/features/rfq/api";
import { inquiryStatus, quantityLabel, sellerStatus, statusIcon } from "@/features/rfq/parts";
import { useSellerAccount } from "@/features/seller/api";
import type { VerificationStatus } from "@/schemas";
import { SellerSales } from "@/features/order/seller-sales";
import { cn } from "@/lib/utils";
import { EmptyPanel, ListPanel, ListRow, OutlinePillLink, PanelRow, SolidPillLink, StatCards } from "./parts";
import { StatusIcon } from "@/components/ui/status-icon";

/**
 * Figma "Seller – Dashboard (Light)". Real data (developer report, 18 Nov
 * 2026): the setup checklist ticks off from the seller's own products and
 * profile and disappears once every step is done; the numbers and the two
 * panels show the seller's live products and quote requests. Sales and
 * money (6 Dec 2026): features/order/seller-sales.tsx.
 *
 * A manufacturer (6 Dec 2026) gets the same overview without sales and
 * money (no orders on Muhrak): live products, buyers' inquiries (each opens
 * its conversation in Messages) and their products.
 */
export function SellerDashboard() {
  const user = useCurrentUser("seller");
  const account = useSellerAccount();
  const products = useProductsPreview();
  const rfqs = useSellerRfqsPreview();
  if (!user) return null;
  const manufacturer = user.sellerKind === "manufacturer";

  const productCounts = products.data?.counts;
  const totalProducts = productCounts ? productCounts.all + productCounts.archived : 0;
  const live = productCounts?.published ?? 0;
  const openRfqs = rfqs.data?.counts.open ?? 0;
  const ready = account.isSuccess && products.isSuccess;
  const steps = ready
    ? setupSteps({ hasProduct: totalProducts > 0, hasProfile: Boolean(account.data?.profile), verification: account.data?.verification.status ?? "draft" })
    : null;

  return (
    <>
      {/* The seller's details in a black card, like the Buyer Centre welcome card (developer request, 18 Nov 2026). */}
      <section
        aria-label="Your account"
        className="flex flex-col gap-6 rounded-[24px] bg-feature px-5 py-6 sm:px-7 xl:flex-row xl:items-center xl:gap-4"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-2.5 leading-[normal]">
          <h1 className="text-[24px] font-medium tracking-[-0.02em] break-words text-white sm:text-[32px]">Welcome, {user.fullName}</h1>
          <p className="truncate text-base text-feature-muted">{user.email}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <OutlinePillLink href="/seller/store" onDark>
            View my store
          </OutlinePillLink>
          {/* Products come after verification (developer report, 7 Dec 2026): the button shows once the company is verified. */}
          {account.data?.verification.status === "approved" ? (
            <SolidPillLink href="/seller/products/new" icon="plus">
              Add product
            </SolidPillLink>
          ) : null}
        </div>
      </section>
      {/* Shown only while something is left to do; gone once all steps are done. */}
      {steps && steps.some((step) => !step.done) ? <FinishSetup steps={steps} /> : null}
      <StatCards
        stats={[
          {
            label: "Live products",
            value: live,
            note: live > 0 ? "Buyers can find these" : totalProducts > 0 ? "Publish a product to go live" : "Add a product to go live",
          },
          manufacturer
            ? { label: "Inquiries", value: rfqs.data?.counts.all ?? 0, note: "From buyers, answered in Messages" }
            : { label: "Quote requests", value: openRfqs, note: openRfqs > 0 ? "Waiting for your reply" : "New requests from buyers" },
          { label: "Store views", value: 0, note: "Last 30 days" },
        ]}
      />
      {/* Sales and money from the seller's own orders (developer request, 6 Dec 2026); manufacturers have no orders. */}
      {manufacturer ? null : <SellerSales />}
      <PanelRow>
        {rfqs.data && rfqs.data.items.length > 0 ? (
          <ListPanel title={manufacturer ? "Inquiries" : "Quote requests"} link={manufacturer ? { href: "/seller/messages", label: "Messages" } : { href: "/seller/rfq-inbox", label: "View all" }}>
            {rfqs.data.items.map((rfq) => {
              const status = manufacturer ? inquiryStatus() : sellerStatus(rfq.status);
              return (
                <ListRow
                  key={rfq.id}
                  href={manufacturer ? `/seller/messages?rfq=${encodeURIComponent(rfq.id)}` : `/seller/rfq-inbox?id=${encodeURIComponent(rfq.id)}`}
                  photo={rfq.product?.photoUrl ?? null}
                  title={rfq.partName}
                  meta={`${rfq.reference} · ${quantityLabel(rfq.quantity, rfq.unit)} · ${rfq.deliveryCity}`}
                  side={<StatusIcon status={statusIcon(status)} />}
                />
              );
            })}
          </ListPanel>
        ) : (
          <EmptyPanel
            title={manufacturer ? "Inquiries" : "Quote requests"}
            link={manufacturer ? { href: "/seller/messages", label: "Messages" } : { href: "/seller/rfq-inbox", label: "View all" }}
            icon="empty-message"
            emptyTitle={manufacturer ? "No inquiries yet" : "No quote requests yet"}
            emptyText={manufacturer ? "When a buyer asks about one of your products, it shows up here." : "When a buyer asks for a price, it shows up here."}
          />
        )}
        {products.data && products.data.items.length > 0 ? (
          <ListPanel title="Your products" link={{ href: "/seller/products", label: "Manage" }}>
            {products.data.items.map((product) => (
              <ListRow
                key={product.id}
                href={`/seller/products/${encodeURIComponent(product.id)}`}
                photo={product.coverThumbUrl}
                title={product.name}
                meta={[product.partNumber, priceLabel(product.price)].filter(Boolean).join(" · ")}
                side={<ProductStatusChip status={product.status} stock={product.stockQuantity} compact />}
              />
            ))}
          </ListPanel>
        ) : (
          <EmptyPanel
            title="Your products"
            link={{ href: "/seller/products", label: "Manage" }}
            icon="empty-box"
            emptyTitle="No products yet"
            emptyText="Add your first product to appear in search."
          />
        )}
      </PanelRow>
    </>
  );
}

interface Step {
  title: string;
  text: string;
  done?: boolean;
  action?: { href: string; label: string; tone: "accent" | "white" };
}

/**
 * The setup order follows the rule that only a verified company sells on Muhrak (developer report, 7 Dec 2026):
 * the company profile and verification come first, products after. Until the company is approved the
 * product step has no button and says why.
 */
function setupSteps({ hasProduct, hasProfile, verification }: { hasProduct: boolean; hasProfile: boolean; verification: VerificationStatus }): Step[] {
  const verified = verification === "approved";
  return [
    { title: "Account created", text: "Your seller account is ready.", done: true },
    verified
      ? { title: "Get your company verified", text: "Your company is verified.", done: true }
      : verification === "pending"
        ? { title: "Get your company verified", text: "Muhrak is reviewing your company. We'll email you when it's done." }
        : verification === "rejected"
          ? {
              title: "Get your company verified",
              text: "Some details need changes. Check the notes and send it again.",
              action: { href: "/seller/verification", label: "See what to change", tone: "white" },
            }
          : hasProfile
            ? {
                title: "Get your company verified",
                text: "Add your documents and send your company for review.",
                action: { href: "/seller/verification", label: "Start verification", tone: "white" },
              }
            : {
                title: "Get your company verified",
                text: "Fill in your company profile, then add your documents.",
                action: { href: "/seller/company-profile", label: "Complete profile", tone: "white" },
              },
    hasProduct && verified
      ? { title: "Add your first product", text: "Your first product is in your catalogue.", done: true }
      : verified
        ? {
            title: "Add your first product",
            text: "Buyers can find you once a product is live.",
            action: { href: "/seller/products/new", label: "Add product", tone: "accent" },
          }
        : { title: "Add your first product", text: "You can add products once your company is verified." },
  ];
}

function FinishSetup({ steps }: { steps: Step[] }) {
  const done = steps.filter((step) => step.done).length;
  return (
    <section aria-label="Finish setting up your store" className="flex flex-col gap-4 rounded-[24px] bg-feature px-5 py-[22px] sm:px-7">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="flex items-center gap-2 text-sm leading-[normal] text-feature-text">
            <span aria-hidden className="size-[7px] rounded-full bg-success" />
            Getting started
          </p>
          <h2 className="text-[22px] leading-[normal] font-medium tracking-[-0.01em] text-white sm:text-[28px]">Finish setting up your store</h2>
        </div>
        <p className="text-[15px] leading-[normal] text-feature-muted">
          {done} of {steps.length} done
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="Store setup"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={done}
        className="h-1.5 overflow-hidden rounded-full bg-white/12"
      >
        <div className="h-full rounded-full bg-success" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="grid gap-3.5 md:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="flex flex-col gap-2 rounded-[20px] bg-feature-tile px-[22px] pt-4 pb-[18px]">
            <div className="flex items-center gap-2 text-sm leading-[normal] text-feature-text">
              <span aria-hidden className={cn("size-[7px] rounded-full", step.done ? "bg-success" : "bg-step-pending")} />
              <span className="flex-1">{String(index + 1).padStart(2, "0")}</span>
              {step.done ? (
                <span className="text-success">
                  <Icon name="check-circle-done" className="size-[18px]" />
                  <span className="sr-only">Done</span>
                </span>
              ) : null}
            </div>
            <p className={cn("text-xl leading-[normal] font-medium tracking-[-0.01em]", step.done ? "text-feature-muted" : "text-white")}>
              {step.title}
            </p>
            <p className="text-[15px] leading-[1.45] text-feature-copy">{step.text}</p>
            {step.action ? (
              <Link
                href={step.action.href}
                className={cn(
                  "mt-1 flex h-10 w-fit items-center rounded-full px-5 text-sm leading-[normal] font-semibold outline-none hover:opacity-90 focus-visible:ring-3 focus-visible:ring-white/40",
                  step.action.tone === "accent" ? "bg-side-accent text-white" : "bg-white text-sidebar-bg",
                )}
              >
                {step.action.label}
              </Link>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
