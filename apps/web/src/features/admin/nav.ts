import type { IconName } from "@/components/layout/icon";

/**
 * Admin sidebar, cut to what the MVP needs (developer request, 29 Nov 2026).
 * Built: Sellers, Orders, Users, Maintenance Mode. Day 15: Muhrak AI
 * (on/off) opens "Coming soon" until then.
 * Removed until after launch: Dashboard, Products & Categories, RFQs,
 * Payments, Refunds, Support, Notifications, Website pages, SEO, Admin
 * users, Activity logs, System settings.
 */
export interface NavItem {
  label: string;
  href: string;
  icon: IconName;
  count?: number;
}

export function navGroups(pending: number | undefined, attention?: number): { label?: string; items: NavItem[] }[] {
  const soon = (slug: string) => `/admin/soon/${slug}`;
  return [
    {
      label: "Marketplace",
      items: [
        { label: "Sellers", href: "/admin/sellers", icon: "building", count: pending },
        { label: "Orders", href: "/admin/orders", icon: "truck", count: attention },
        { label: "Users", href: "/admin/users", icon: "users" },
      ],
    },
    {
      label: "Platform",
      items: [
        { label: "Muhrak AI", href: soon("ai"), icon: "muhrak-ai" },
        { label: "Maintenance Mode", href: "/admin/maintenance", icon: "wrench" },
      ],
    },
  ];
}

export const SOON_PAGES: Record<string, string> = Object.fromEntries(
  navGroups(undefined)
    .flatMap((group) => group.items)
    .filter((item) => item.href.startsWith("/admin/soon/"))
    .map((item) => [item.href.slice("/admin/soon/".length), item.label]),
);
