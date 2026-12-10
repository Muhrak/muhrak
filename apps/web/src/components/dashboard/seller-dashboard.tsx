"use client";

import Link from "next/link";
import { Icon, type IconName } from "@/components/layout/icon";
import { useCurrentUser } from "@/features/auth/hooks";
import { useProductsPreview } from "@/features/catalog/api";
import { priceLabel, ProductStatusChip } from "@/features/catalog/parts";
import { useSellerRfqsPreview, useSellerUnseenRfqs } from "@/features/rfq/api";
import { useUnreadMessages } from "@/features/chat/chat-provider";
import { useOrdersWaiting } from "@/features/order/order-alerts";
import { inquiryStatus, quantityLabel, sellerStatus, statusIcon } from "@/features/rfq/parts";
import { useSellerAccount } from "@/features/seller/api";
import { GCC_COUNTRY_NAMES, type SellerAccount, type VerificationStatus } from "@/schemas";
import { SellerSales } from "@/features/order/seller-sales";
import { cn } from "@/lib/utils";
import { EmptyPanel, ListPanel, ListRow, OutlinePillLink, PanelRow, SolidPillLink, StatCards } from "./parts";
import { StatusIcon } from "@/components/ui/status-icon";
import { NotificationBellButton } from "@/features/chat/notification-toggle";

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
      {/*
        Two cards side by side, like the Buyer Centre (developer request, 8 Dec 2026; was one long black card):
        the seller's details on the left, the main buttons and quick links on the right.
      */}
      <div className="grid gap-5 lg:grid-cols-2">
        <AccountCard name={user.fullName} email={user.email} manufacturer={manufacturer} account={account.data} />
        <ActionsCard manufacturer={manufacturer} verified={account.data?.verification.status === "approved"} />
      </div>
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

const VERIFICATION_LINE: Record<VerificationStatus, { text: string; className: string; icon: IconName }> = {
  approved: { text: "Verified", className: "text-success", icon: "check-circle" },
  pending: { text: "Verification in review", className: "text-text-muted", icon: "clock" },
  rejected: { text: "Verification needs changes", className: "text-destructive", icon: "alert-circle" },
  draft: { text: "Not verified yet", className: "text-text-muted", icon: "shield" },
};

/** Left card: who is signed in, the company's logo, kind, place and verification (plain text with icons, no pills). */
function AccountCard({ name, email, manufacturer, account }: { name: string; email: string; manufacturer: boolean; account: SellerAccount | undefined }) {
  const profile = account?.profile ?? null;
  const verification = VERIFICATION_LINE[account?.verification.status ?? "draft"];
  const initials = (profile?.companyName ?? name)
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <section aria-label="Your account" className="flex min-w-0 items-center gap-4 rounded-[24px] bg-panel px-5 py-6 shadow-raised sm:gap-5 sm:px-7">
      <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-[16px] bg-[#ededf0] text-lg font-semibold text-text-strong sm:size-[72px] sm:text-xl">
        {profile?.logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed link to the seller's own logo
          <img src={profile.logo.url} alt="" className="size-full object-cover" />
        ) : (
          initials
        )}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 leading-[normal]">
        <h1 className="text-[22px] font-medium tracking-[-0.02em] break-words text-text-strong sm:text-[28px]">Welcome, {name}</h1>
        <p className="truncate text-[15px] text-text-muted">{email}</p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-text-muted">
          <span>{manufacturer ? "Manufacturer" : "Parts seller"}</span>
          {profile ? (
            <span className="flex items-center gap-1">
              <Icon name="globe" className="size-3.5" />
              {profile.city}, {GCC_COUNTRY_NAMES[profile.country]}
            </span>
          ) : null}
          <span className={cn("flex items-center gap-1 font-medium", verification.className)}>
            <Icon name={verification.icon} className="size-3.5" />
            {verification.text}
          </span>
        </p>
      </div>
      {/* Notifications on/off (developer request, 10 Dec 2026). */}
      <NotificationBellButton className="self-start" />
    </section>
  );
}

/**
 * Right card (black, like the Muhrak AI card on the buyer side): the main
 * buttons and quick links to the pages a seller opens most, each with its
 * live count (the same numbers as the sidebar). No duplicate of the setup
 * steps' buttons: "Add product" shows only once the company is verified.
 */
function ActionsCard({ manufacturer, verified }: { manufacturer: boolean; verified: boolean }) {
  const unseenRfqs = useSellerUnseenRfqs();
  const unread = useUnreadMessages();
  const waiting = useOrdersWaiting("seller");
  const links: { href: string; label: string; icon: IconName; count?: number }[] = manufacturer
    ? [
        { href: "/seller/messages", label: "Messages", icon: "message", count: unread },
        { href: "/seller/products", label: "Products", icon: "box" },
        { href: "/seller/company-profile", label: "Company profile", icon: "building" },
      ]
    : [
        { href: "/seller/rfq-inbox", label: "RFQ Inbox", icon: "mail", count: unseenRfqs },
        { href: "/seller/orders", label: "Orders", icon: "truck", count: waiting },
        { href: "/seller/messages", label: "Messages", icon: "message", count: unread },
        { href: "/seller/products", label: "Products", icon: "box" },
      ];
  return (
    <section aria-label="Quick actions" className="flex min-w-0 flex-col gap-4 rounded-[24px] bg-feature px-5 py-5 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[15px] font-medium text-white">Quick actions</p>
        {/* Phones: the two buttons share one row. */}
        <div className="flex w-full gap-2.5 sm:w-auto max-sm:[&>a]:flex-1 max-sm:[&>a]:justify-center max-sm:[&>a]:px-3">
          <OutlinePillLink href="/seller/store" onDark>
            View my store
          </OutlinePillLink>
          {/* Products come after verification (developer report, 7 Dec 2026). */}
          {verified ? (
            <SolidPillLink href="/seller/products/new" icon="plus">
              Add product
            </SolidPillLink>
          ) : null}
        </div>
      </div>
      <nav aria-label="Go to" className={cn("grid gap-2.5", manufacturer ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4")}>
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="flex min-w-0 items-center gap-2.5 rounded-[14px] border border-white/9 bg-white/5 px-3 py-3 text-sm text-white outline-none transition-colors hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-white/30"
          >
            <Icon name={link.icon} className="size-[18px] shrink-0 text-feature-muted" />
            <span className="min-w-0 flex-1 truncate">{link.label}</span>
            {link.count ? (
              <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-side-accent px-1.5 text-[11px] leading-none font-semibold tabular-nums">
                {link.count > 99 ? "99+" : link.count}
                <span className="sr-only"> new</span>
              </span>
            ) : null}
          </Link>
        ))}
      </nav>
    </section>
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
