/**
 * Buyer nav links (Figma "Buyer – Landing v2" › Nav › Links). "Manufacturers"
 * was renamed "Sellers" (developer decision, 14 Nov 2026: one seller type).
 * Garage is its own page (30 Nov 2026). Manufacturers came back as their
 * own page (6 Dec 2026, manufacturer accounts).
 */
export const NAV_LINKS: { label: string; href?: string }[] = [
  { label: "Sellers", href: "/sellers" },
  { label: "Manufacturers", href: "/manufacturers" },
  { label: "Muhrak AI", href: "/ai" },
  { label: "Garage", href: "/garage" },
];

/**
 * Seller landing nav. Only links to real pages (developer decision, 1 Dec
 * 2026: the Figma placeholders Solutions, Resources, Pricing and Muhrak AI
 * were removed). How to sell and Pricing are real pages (1 Dec 2026).
 * Garage: buyers' posts of parts they could not find.
 */
export const SELLER_NAV_LINKS: { label: string; href?: string }[] = [
  { label: "How to sell", href: "/how-to-sell" },
  { label: "Pricing", href: "/pricing" },
  // The seller Garage (1 Dec 2026); buyers have their own at /garage.
  { label: "Garage", href: "/sell/garage" },
];
