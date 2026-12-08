"use client";

import { ChevronDown, Search, X } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import {
  CONDITION_LABELS,
  PART_SOURCE_LABELS,
  productAvailabilitySchema,
  productConditionSchema,
  productPartSourceSchema,
  type ProductAvailability,
  type ProductCondition,
  type ProductPartSource,
} from "@/schemas";
import { cn } from "@/lib/utils";
import { ChipRow, softFocus } from "./soft";

/**
 * Buyer filters (8 Dec 2026) on a store's product list and on Muhrak AI
 * results: part type, condition, availability, brand, machine make. Kept in
 * the URL (short keys) so Back, Forward and shared links keep them. Values
 * read from the URL are checked; anything unknown is dropped, and the API
 * checks them again.
 */
export interface ProductFilterValues {
  partSource?: ProductPartSource;
  condition?: ProductCondition;
  availability?: ProductAvailability;
  brand?: string;
  make?: string;
}

const KEYS = { partSource: "type", condition: "cond", availability: "avail", brand: "brand", make: "make" } as const;

const AVAILABILITY_FILTER_LABELS: Record<ProductAvailability, string> = { in_stock: "In stock", on_order: "Ships in days", on_request: "On request" };

function text(value: string | null, max: number): string | undefined {
  const trimmed = value?.trim().slice(0, max);
  return trimmed ? trimmed : undefined;
}

export function readProductFilters(params: URLSearchParams | { get(key: string): string | null }): ProductFilterValues {
  return {
    partSource: productPartSourceSchema.safeParse(params.get(KEYS.partSource)).data,
    condition: productConditionSchema.safeParse(params.get(KEYS.condition)).data,
    availability: productAvailabilitySchema.safeParse(params.get(KEYS.availability)).data,
    brand: text(params.get(KEYS.brand), 60),
    make: text(params.get(KEYS.make), 40),
  };
}

/** Adds the set filters to a URL query. */
export function writeProductFilters(query: URLSearchParams, filters: ProductFilterValues) {
  for (const [field, key] of Object.entries(KEYS) as [keyof ProductFilterValues, string][]) {
    const value = filters[field];
    if (value) query.set(key, value);
  }
}

/** Adds the set filters to an API request (the API's own names). */
export function apiProductFilters(params: URLSearchParams, filters: ProductFilterValues) {
  for (const field of Object.keys(KEYS) as (keyof ProductFilterValues)[]) {
    const value = filters[field];
    if (value) params.set(field, value);
  }
}

export function hasProductFilters(filters: ProductFilterValues): boolean {
  return Object.values(filters).some(Boolean);
}

const pillClass = cn(
  "h-9 rounded-full border-0 text-[14px] leading-none font-medium transition-colors",
  softFocus,
);
const idleClass = "bg-black/[0.055] text-ink-secondary hover:bg-black/[0.09]";
const setClass = "bg-ink text-white hover:bg-ink";

/**
 * The filter row (8 Dec 2026, tidied on developer request): small grey pills
 * in the chips' style, each a dropdown with its own chevron or a short text
 * box with a search mark; a set filter turns dark like a selected chip. One
 * row that scrolls sideways without a scrollbar when it does not fit.
 */
export function ProductFilterBar({
  value,
  onChange,
  className,
}: {
  value: ProductFilterValues;
  onChange: (next: ProductFilterValues) => void;
  className?: string;
}) {
  const set = (patch: Partial<ProductFilterValues>) => onChange({ ...value, ...patch });
  return (
    <ChipRow label="Filters" className={className}>
      <SelectFilter
        label="Part type"
        value={value.partSource ?? ""}
        onChange={(next) => set({ partSource: productPartSourceSchema.safeParse(next).data })}
        options={productPartSourceSchema.options.map((item) => [item, PART_SOURCE_LABELS[item]])}
      />
      <SelectFilter
        label="Condition"
        value={value.condition ?? ""}
        onChange={(next) => set({ condition: productConditionSchema.safeParse(next).data })}
        options={productConditionSchema.options.map((item) => [item, CONDITION_LABELS[item]])}
      />
      <SelectFilter
        label="Availability"
        value={value.availability ?? ""}
        onChange={(next) => set({ availability: productAvailabilitySchema.safeParse(next).data })}
        options={productAvailabilitySchema.options.map((item) => [item, AVAILABILITY_FILTER_LABELS[item]])}
      />
      <TextFilter key={`brand-${value.brand ?? ""}`} label="Brand" max={60} value={value.brand} onCommit={(brand) => set({ brand })} />
      <TextFilter key={`make-${value.make ?? ""}`} label="Machine make" max={40} value={value.make} onCommit={(make) => set({ make })} />
      {hasProductFilters(value) ? (
        <button
          type="button"
          onClick={() => onChange({})}
          className={cn("inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-2.5 text-[14px] font-medium text-ink-tertiary hover:text-ink", softFocus)}
        >
          <X aria-hidden className="size-3.5" strokeWidth={2} />
          Clear all
        </button>
      ) : null}
    </ChipRow>
  );
}

/** A dropdown pill: shows its name until a value is chosen; the first option sets it back to any. */
function SelectFilter({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}) {
  return (
    <span className="relative inline-flex shrink-0">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(pillClass, "cursor-pointer appearance-none pr-8 pl-3.5", value ? setClass : idleClass)}
      >
        <option value="">{value ? `Any ${label.toLowerCase()}` : label}</option>
        {options.map(([item, name]) => (
          <option key={item} value={item}>
            {name}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden strokeWidth={2} className={cn("pointer-events-none absolute top-1/2 right-3 size-3.5 -translate-y-1/2", value ? "text-white/80" : "text-ink-tertiary")} />
    </span>
  );
}

/** A short text filter: applied on Enter or on leaving the box, so the list does not reload on every key. */
function TextFilter({ label, max, value, onCommit }: { label: string; max: number; value: string | undefined; onCommit: (value: string | undefined) => void }) {
  const [draft, setDraft] = useState(value ?? "");
  function commit() {
    const next = text(draft, max);
    if (next !== value) onCommit(next);
  }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    }
  }
  return (
    <span className="relative inline-flex shrink-0">
      <Search aria-hidden strokeWidth={2} className={cn("pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2", value ? "text-white/80" : "text-ink-tertiary")} />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        maxLength={max}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
        className={cn(
          pillClass,
          "w-[148px] pr-3.5 pl-8 [&::-webkit-search-cancel-button]:hidden",
          value ? cn(setClass, "placeholder:text-white/60") : cn(idleClass, "placeholder:text-ink-secondary"),
        )}
      />
    </span>
  );
}
