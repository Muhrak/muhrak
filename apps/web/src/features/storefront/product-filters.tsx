"use client";

import { X } from "lucide-react";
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
import { softFocus } from "./soft";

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

const fieldClass = cn(
  "h-9 shrink-0 rounded-full border-0 bg-black/[0.055] px-3.5 text-[14px] text-ink-secondary transition-colors hover:bg-black/[0.09]",
  softFocus,
);
const setClass = "bg-ink text-white hover:bg-ink";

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
    <div role="group" aria-label="Filters" className={cn("-mx-1 flex items-center gap-2 overflow-x-auto px-1 py-1 sm:flex-wrap sm:overflow-visible", className)}>
      <select
        aria-label="Part type"
        value={value.partSource ?? ""}
        onChange={(event) => set({ partSource: productPartSourceSchema.safeParse(event.target.value).data })}
        className={cn(fieldClass, value.partSource && setClass)}
      >
        <option value="">Any part type</option>
        <option value="genuine">{PART_SOURCE_LABELS.genuine}</option>
        <option value="aftermarket">{PART_SOURCE_LABELS.aftermarket}</option>
        <option value="other">{PART_SOURCE_LABELS.other}</option>
      </select>
      <select
        aria-label="Condition"
        value={value.condition ?? ""}
        onChange={(event) => set({ condition: productConditionSchema.safeParse(event.target.value).data })}
        className={cn(fieldClass, value.condition && setClass)}
      >
        <option value="">Any condition</option>
        {productConditionSchema.options.map((item) => (
          <option key={item} value={item}>
            {CONDITION_LABELS[item]}
          </option>
        ))}
      </select>
      <select
        aria-label="Availability"
        value={value.availability ?? ""}
        onChange={(event) => set({ availability: productAvailabilitySchema.safeParse(event.target.value).data })}
        className={cn(fieldClass, value.availability && setClass)}
      >
        <option value="">Any availability</option>
        {productAvailabilitySchema.options.map((item) => (
          <option key={item} value={item}>
            {AVAILABILITY_FILTER_LABELS[item]}
          </option>
        ))}
      </select>
      <TextFilter key={`brand-${value.brand ?? ""}`} label="Brand" max={60} value={value.brand} onCommit={(brand) => set({ brand })} />
      <TextFilter key={`make-${value.make ?? ""}`} label="Machine make" max={40} value={value.make} onCommit={(make) => set({ make })} />
      {hasProductFilters(value) ? (
        <button type="button" onClick={() => onChange({})} className={cn("inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[14px] text-ink-tertiary hover:text-ink", softFocus)}>
          <X aria-hidden className="size-3.5" />
          Clear
        </button>
      ) : null}
    </div>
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
    <input
      type="search"
      aria-label={label}
      placeholder={label}
      maxLength={max}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
      className={cn(fieldClass, "w-[136px] placeholder:text-ink-tertiary", value && "ring-1 ring-ink/40")}
    />
  );
}
