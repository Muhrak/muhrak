import { formatMoney, unitSuffix, type Money, type ProductPartSource, type ProductUnit } from "@/schemas";
import { cn } from "@/lib/utils";

/**
 * Buyer-side product pieces (8 Dec 2026): the part type badge and the price
 * with its unit ("5.250 OMR / box of 12", or "Request a quote").
 */

const PART_TYPE_SHORT: Record<Exclude<ProductPartSource, "other">, string> = { genuine: "Genuine", aftermarket: "Aftermarket" };

/** "Genuine" or "Aftermarket"; nothing for "other" (it says nothing to a buyer). */
export function PartTypeBadge({ partSource, className }: { partSource: ProductPartSource; className?: string }) {
  if (partSource === "other") return null;
  return (
    <span
      title={partSource === "genuine" ? "Genuine (OEM) part" : "Aftermarket part"}
      className={cn(
        "inline-flex h-[22px] shrink-0 items-center rounded-full px-2 text-[12px] leading-none font-medium",
        partSource === "genuine" ? "bg-[#e8f1fd] text-[#1f5fbf]" : "bg-black/[0.055] text-ink-secondary",
        className,
      )}
    >
      {PART_TYPE_SHORT[partSource]}
    </span>
  );
}

export function priceWithUnit(product: { price: Money | null; unit: ProductUnit; unitsPerPack: number }): string {
  return product.price ? `${formatMoney(product.price)}${unitSuffix(product.unit, product.unitsPerPack)}` : "Request a quote";
}
