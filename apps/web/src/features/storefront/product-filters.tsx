"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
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

const BRAND_MAX = 60;
const MAKE_MAX = 40;

function text(value: string | null | undefined, max: number): string | undefined {
  const trimmed = value?.trim().slice(0, max);
  return trimmed ? trimmed : undefined;
}

export function readProductFilters(params: URLSearchParams | { get(key: string): string | null }): ProductFilterValues {
  return {
    partSource: productPartSourceSchema.safeParse(params.get(KEYS.partSource)).data,
    condition: productConditionSchema.safeParse(params.get(KEYS.condition)).data,
    availability: productAvailabilitySchema.safeParse(params.get(KEYS.availability)).data,
    brand: text(params.get(KEYS.brand), BRAND_MAX),
    make: text(params.get(KEYS.make), MAKE_MAX),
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

/** A choice list for the Filters panel (a store's categories, document types, directory categories). */
export interface FilterChoice {
  /** "" = any. */
  value: string;
  options: { id: string; name: string }[];
}

/** The set filters as removable chips, in the panel's order. */
function activeChips(value: ProductFilterValues): { field: keyof ProductFilterValues; label: string }[] {
  const chips: { field: keyof ProductFilterValues; label: string }[] = [];
  if (value.partSource) chips.push({ field: "partSource", label: PART_SOURCE_LABELS[value.partSource] });
  if (value.condition) chips.push({ field: "condition", label: CONDITION_LABELS[value.condition] });
  if (value.availability) chips.push({ field: "availability", label: AVAILABILITY_FILTER_LABELS[value.availability] });
  if (value.brand) chips.push({ field: "brand", label: `Brand: ${value.brand}` });
  if (value.make) chips.push({ field: "make", label: `Make: ${value.make}` });
  return chips;
}

function choiceName(choice: FilterChoice | undefined): string | undefined {
  return choice?.value ? choice.options.find((item) => item.id === choice.value)?.name : undefined;
}

/**
 * The filter bar (developer request, 10 Dec 2026: five pills in a row were
 * confusing). One "Filters" button opens a small panel with every filter
 * under its own heading; the choices apply together with "Show results".
 * The filters in use show under the button as chips with an x, so the buyer
 * always sees what narrows the list. A store's categories are the panel's
 * first section (developer request, 12 Dec 2026: no row of category chips
 * anywhere, only the Filters button); `onChange` then also gets the category
 * ("" = all).
 */
export function ProductFilterBar({
  value,
  onChange,
  category,
  className,
}: {
  value: ProductFilterValues;
  onChange: (next: ProductFilterValues, category?: string) => void;
  category?: FilterChoice;
  className?: string;
}) {
  const categoryName = choiceName(category);
  const chips = activeChips(value);
  const count = chips.length + (categoryName ? 1 : 0);
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex items-center gap-3">
        <FiltersButton value={value} onChange={onChange} category={category} count={count} />
      </div>
      {count > 0 ? (
        <div role="group" aria-label="Filters in use" className="flex flex-wrap items-center gap-2">
          {categoryName ? <ActiveFilterChip label={categoryName} onRemove={() => onChange(value, "")} /> : null}
          {chips.map((chip) => (
            <ActiveFilterChip key={chip.field} label={chip.label} onRemove={() => onChange({ ...value, [chip.field]: undefined }, category?.value)} />
          ))}
          {count > 1 ? (
            <button
              type="button"
              onClick={() => onChange({}, "")}
              className={cn("h-8 rounded-full px-2 text-[13px] font-medium text-ink-tertiary underline-offset-4 hover:text-ink hover:underline", softFocus)}
            >
              Clear all
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** A filter in use, with an x to remove it. */
export function ActiveFilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Remove filter: ${label}`}
      className={cn(
        "inline-flex h-8 max-w-full items-center gap-1.5 rounded-full bg-side-accent/10 pr-2.5 pl-3 text-[13px] font-medium text-side-accent transition-colors hover:bg-side-accent/15",
        softFocus,
      )}
    >
      <span className="truncate">{label}</span>
      <X aria-hidden className="size-3.5 shrink-0" strokeWidth={2.2} />
    </button>
  );
}

/**
 * A "Filters" button with one list of choices (12 Dec 2026, in place of a row
 * of chips): the sellers and manufacturers directory (Category) and a store's
 * Data Room (Document type). The choice in use shows as a chip with an x.
 */
export function ChoiceFilter({
  label,
  choice,
  onChange,
  align = "start",
  className,
}: {
  label: string;
  choice: FilterChoice;
  onChange: (value: string) => void;
  align?: "start" | "end";
  className?: string;
}) {
  const [draft, setDraft] = useState(choice.value);
  const name = choiceName(choice);
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <FilterPopover
        count={name ? 1 : 0}
        align={align}
        canClear={Boolean(draft)}
        onOpen={() => setDraft(choice.value)}
        onClear={() => setDraft("")}
        onApply={() => onChange(draft)}
      >
        <OptionGroup label={label} value={draft || undefined} options={choice.options.map((item) => [item.id, item.name])} onChange={(next) => setDraft(next ?? "")} />
      </FilterPopover>
      {name ? <ActiveFilterChip label={name} onRemove={() => onChange("")} /> : null}
    </div>
  );
}

/** The product filters' button and panel. The panel edits a draft; nothing changes until "Show results". */
function FiltersButton({
  value,
  onChange,
  category,
  count,
}: {
  value: ProductFilterValues;
  onChange: (next: ProductFilterValues, category?: string) => void;
  category?: FilterChoice;
  count: number;
}) {
  const [draft, setDraft] = useState<ProductFilterValues>(value);
  const [draftCategory, setDraftCategory] = useState(category?.value ?? "");
  const set = (patch: Partial<ProductFilterValues>) => setDraft((prev) => ({ ...prev, ...patch }));

  return (
    <FilterPopover
      count={count}
      align="start"
      canClear={hasProductFilters(draft) || Boolean(draftCategory)}
      onOpen={() => {
        // start from what is applied now
        setDraft(value);
        setDraftCategory(category?.value ?? "");
      }}
      onClear={() => {
        setDraft({});
        setDraftCategory("");
      }}
      onApply={() => onChange({ ...draft, brand: text(draft.brand, BRAND_MAX), make: text(draft.make, MAKE_MAX) }, category ? draftCategory : undefined)}
    >
      {category && category.options.length > 1 ? (
        <OptionGroup
          label="Category"
          value={draftCategory || undefined}
          options={category.options.map((item) => [item.id, item.name])}
          onChange={(next) => setDraftCategory(next ?? "")}
        />
      ) : null}
      <OptionGroup
        label="Part type"
        value={draft.partSource}
        options={productPartSourceSchema.options.map((item) => [item, PART_SOURCE_LABELS[item]])}
        onChange={(next) => set({ partSource: productPartSourceSchema.safeParse(next).data })}
      />
      <OptionGroup
        label="Condition"
        value={draft.condition}
        options={productConditionSchema.options.map((item) => [item, CONDITION_LABELS[item]])}
        onChange={(next) => set({ condition: productConditionSchema.safeParse(next).data })}
      />
      <OptionGroup
        label="Availability"
        value={draft.availability}
        options={productAvailabilitySchema.options.map((item) => [item, AVAILABILITY_FILTER_LABELS[item]])}
        onChange={(next) => set({ availability: productAvailabilitySchema.safeParse(next).data })}
      />
      <TextField label="Brand" placeholder="e.g. Caterpillar" max={BRAND_MAX} value={draft.brand ?? ""} onChange={(brand) => set({ brand })} />
      <TextField label="Machine make" placeholder="e.g. Komatsu" max={MAKE_MAX} value={draft.make ?? ""} onChange={(make) => set({ make })} />
    </FilterPopover>
  );
}

/** The "Filters" button and its panel frame. Escape or a click outside closes it unchanged. */
function FilterPopover({
  count,
  align,
  canClear,
  onOpen,
  onClear,
  onApply,
  children,
}: {
  count: number;
  align: "start" | "end";
  canClear: boolean;
  onOpen: () => void;
  onClear: () => void;
  onApply: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  function toggle() {
    if (open) return close();
    onOpen();
    setOpen(true);
  }

  function apply(event: FormEvent) {
    event.preventDefault();
    onApply();
    close();
  }

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={cn(
          "inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[14px] leading-none font-medium transition-colors",
          count > 0 || open ? "bg-ink text-white hover:bg-ink" : "bg-black/[0.055] text-ink-secondary hover:bg-black/[0.09]",
          softFocus,
        )}
      >
        <SlidersHorizontal aria-hidden className="size-4" strokeWidth={2} />
        Filters
        {count > 0 ? (
          <span className="inline-flex size-5 items-center justify-center rounded-full bg-white text-[11px] font-semibold text-ink">
            {count}
            <span className="sr-only"> in use</span>
          </span>
        ) : null}
      </button>

      {open ? (
        <form
          id={panelId}
          role="dialog"
          aria-label="Filters"
          onSubmit={apply}
          className={cn(
            "absolute top-full z-30 mt-2 flex w-[360px] max-w-[calc(100vw-2rem)] flex-col rounded-[20px] bg-white text-left shadow-[0_18px_44px_-12px_rgba(10,11,18,0.28),inset_0_0_0_1px_rgba(10,11,18,0.08)]",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          <div className="flex items-center justify-between py-3 pr-3 pl-5">
            <span className="text-[15px] font-semibold text-ink">Filters</span>
            <button
              type="button"
              aria-label="Close filters"
              onClick={close}
              className={cn("flex size-8 items-center justify-center rounded-full text-ink-tertiary hover:bg-black/5 hover:text-ink", softFocus)}
            >
              <X aria-hidden className="size-4" strokeWidth={2} />
            </button>
          </div>

          <div className="flex max-h-[min(60vh,480px)] flex-col gap-5 overflow-y-auto px-5 pt-1 pb-5">{children}</div>

          <div className="flex items-center justify-between gap-3 border-t border-black/[0.07] px-5 py-3">
            <button
              type="button"
              onClick={onClear}
              disabled={!canClear}
              className={cn("h-9 rounded-full px-1 text-[14px] font-medium text-ink-secondary hover:text-ink disabled:pointer-events-none disabled:text-ink-placeholder", softFocus)}
            >
              Clear all
            </button>
            <button type="submit" className={cn("h-10 rounded-full bg-ink px-5 text-[14px] font-medium text-white hover:bg-ink/90", softFocus)}>
              Show results
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

/** One filter's choices as small chips; clicking the chosen one again sets it back to any. */
function OptionGroup({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | undefined;
  options: [string, string][];
  onChange: (value: string | undefined) => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-2.5">
      <span id={id} className="text-[13px] font-medium text-ink-tertiary">
        {label}
      </span>
      <div className="flex flex-wrap gap-2">
        {options.map(([item, name]) => {
          const on = value === item;
          return (
            <button
              key={item}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? undefined : item)}
              className={cn(
                "h-9 rounded-full px-3.5 text-[14px] leading-none font-medium transition-colors",
                on ? "bg-ink text-white" : "bg-black/[0.055] text-ink-secondary hover:bg-black/[0.09]",
                softFocus,
              )}
            >
              {name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function TextField({
  label,
  placeholder,
  max,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  max: number;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[13px] font-medium text-ink-tertiary">
        {label}
      </label>
      <input
        id={id}
        type="text"
        maxLength={max}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "h-10 rounded-[12px] bg-black/[0.045] px-3.5 text-[14px] text-ink outline-none placeholder:text-ink-placeholder focus:bg-white focus:shadow-[inset_0_0_0_1px_rgba(10,11,18,0.18)]",
        )}
      />
    </div>
  );
}
