import type { IconName } from "@/components/layout/icon";

/**
 * Admin sidebar, cut to what the MVP needs (developer request, 29 Nov 2026).
 * Built: Sellers, Orders, Users, Garage, Muhrak AI (on/off and cost) and
 * Maintenance Mode (Garage and Muhrak AI: 2 Dec 2026, Day 15).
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
  return [
    {
      label: "Marketplace",
      items: [
        { label: "Sellers", href: "/admin/sellers", icon: "building", count: pending },
        // Manufacturers Muhrak lists and manages itself, with no account (11 Dec 2026).
        { label: "Manufacturers", href: "/admin/manufacturers", icon: "box" },
        { label: "Orders", href: "/admin/orders", icon: "truck", count: attention },
        { label: "Users", href: "/admin/users", icon: "users" },
        { label: "Garage", href: "/admin/garage", icon: "layers" },
      ],
    },
    {
      label: "Platform",
      items: [
        { label: "Muhrak AI", href: "/admin/ai", icon: "muhrak-ai" },
        { label: "Maintenance Mode", href: "/admin/maintenance", icon: "wrench" },
      ],
    },
  ];
}
