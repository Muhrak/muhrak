import type { PortalSide } from "@/features/auth/paths";
import type { SellerKind } from "@/schemas";
import type { IconName } from "./icon";

/**
 * Sidebar menus, from Figma "Buyer Sidebar" and "Seller Sidebar".
 * Each item's slug is the first path segment after /buyer or /seller. Pages
 * not built yet show a "coming soon" screen (see the [...section] routes).
 */

export interface NavLink {
  label: string;
  slug: string;
  icon?: IconName;
}

export interface NavGroup {
  /** Small uppercase heading (seller), or an expandable parent item (buyer "Messages"). */
  label: string;
  icon?: IconName;
  collapsible?: boolean;
  items: NavLink[];
}

export type NavEntry = NavLink | NavGroup;

export function isGroup(entry: NavEntry): entry is NavGroup {
  return "items" in entry;
}

export const BUYER_NAV: NavEntry[] = [
  { label: "Dashboard", slug: "dashboard", icon: "grid" },
  {
    label: "Messages",
    icon: "message",
    collapsible: true,
    items: [
      { label: "Messenger", slug: "messages" },
      { label: "Inquiries & RFQs", slug: "requests" },
    ],
  },
  { label: "Orders", slug: "orders", icon: "box" },
  { label: "Payments", slug: "payments", icon: "credit-card" },
  // Settings lives in the account menu (the profile card), on both sides (developer request, 2 Dec 2026).
];

/**
 * Seller menu, cut to what the MVP needs (developer request, 22 Nov 2026).
 * Removed: Quotations (inside each request in RFQ Inbox), Categories (set by
 * Muhrak), Inventory and Pricing (fields of a product), Transactions (in
 * Payouts), Analytics (after launch), Team Members (one account per seller),
 * Settings and Help & Support (not in the MVP plan). Payouts is Day 15.
 */
export const SELLER_NAV: NavEntry[] = [
  {
    label: "Workspace",
    items: [
      { label: "Dashboard", slug: "dashboard", icon: "grid" },
      { label: "RFQ Inbox", slug: "rfq-inbox", icon: "mail" },
      { label: "Messages", slug: "messages", icon: "message" },
      { label: "Orders", slug: "orders", icon: "truck" },
      { label: "Products", slug: "products", icon: "box" },
    ],
  },
  {
    label: "Finance",
    items: [{ label: "Payouts", slug: "payouts", icon: "credit-card" }],
  },
  {
    label: "Company",
    items: [
      { label: "Company Profile", slug: "company-profile", icon: "building" },
      { label: "Documents", slug: "documents", icon: "file" },
      { label: "Verification", slug: "verification", icon: "check-circle" },
    ],
  },
];

/**
 * Manufacturer menu (developer decision, 6 Dec 2026): a catalogue and chat
 * with buyers. No RFQ Inbox (their inquiries open in Messages), no Orders,
 * no Payouts (manufacturers do not quote or sell on Muhrak).
 */
export const MANUFACTURER_NAV: NavEntry[] = [
  {
    label: "Workspace",
    items: [
      { label: "Dashboard", slug: "dashboard", icon: "grid" },
      { label: "Messages", slug: "messages", icon: "message" },
      { label: "Products", slug: "products", icon: "box" },
    ],
  },
  {
    label: "Company",
    items: [
      { label: "Company Profile", slug: "company-profile", icon: "building" },
      { label: "Documents", slug: "documents", icon: "file" },
      { label: "Verification", slug: "verification", icon: "check-circle" },
    ],
  },
];

export const PORTAL_NAV: Record<PortalSide, NavEntry[]> = { buyer: BUYER_NAV, seller: SELLER_NAV };

/** The menu for this side and, on the seller side, this kind of seller account. */
export function portalNav(side: PortalSide, sellerKind?: SellerKind | null): NavEntry[] {
  return side === "seller" && sellerKind === "manufacturer" ? MANUFACTURER_NAV : PORTAL_NAV[side];
}

/** Pages linked from dashboards that are not in the menu. */
const EXTRA_SECTIONS: Record<PortalSide, Record<string, string>> = {
  buyer: {},
  seller: { store: "My store" },
};

/** Label for a section slug, or undefined if the slug is not a known page. */
export function sectionLabel(side: PortalSide, slug: string): string | undefined {
  for (const entry of PORTAL_NAV[side]) {
    const links = isGroup(entry) ? entry.items : [entry];
    const match = links.find((link) => link.slug === slug);
    if (match) return match.label;
  }
  return EXTRA_SECTIONS[side][slug];
}

/** The sidebar icon and group of a section slug (any seller menu on the seller side), for its page title. */
export function sectionInfo(side: PortalSide, slug: string): { icon?: IconName; group?: string } {
  const menus = side === "seller" ? [SELLER_NAV, MANUFACTURER_NAV] : [BUYER_NAV];
  for (const menu of menus) {
    for (const entry of menu) {
      const links = isGroup(entry) ? entry.items : [entry];
      const match = links.find((link) => link.slug === slug);
      // Buyer groups ("Messages") are expandable items, not section labels.
      if (match) return { icon: match.icon ?? entry.icon, group: isGroup(entry) && !entry.collapsible ? entry.label : undefined };
    }
  }
  return {};
}

export function allSectionSlugs(side: PortalSide): string[] {
  const slugs = PORTAL_NAV[side].flatMap((entry) => (isGroup(entry) ? entry.items : [entry]).map((link) => link.slug));
  return [...slugs, ...Object.keys(EXTRA_SECTIONS[side])];
}
