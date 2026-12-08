"use client";

import { ChevronDown, Pencil, X } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";
import { DISTRIBUTOR_LIMITS, distributorSchema, ISO_COUNTRY_CODES, type Distributor } from "@/schemas";
import { cn } from "@/lib/utils";
import { describedBy, FieldBlock, focusRing, inputClass } from "./parts";

/**
 * "Distributors" on the company profile (8 Dec 2026): companies that sell
 * your parts, shown on your store's Distributor list. Kept like the brands:
 * the list changes here and is saved with the profile. Checked with the
 * same schema as the API before it is added.
 */

const COUNTRY_NAMES = new Intl.DisplayNames(["en"], { type: "region" });
export const countryName = (code: string) => COUNTRY_NAMES.of(code) ?? code;
const COUNTRY_OPTIONS = ISO_COUNTRY_CODES.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name));

type Draft = { name: string; country: string; city: string; phone: string; email: string; website: string };
type DraftErrors = Partial<Record<keyof Draft, string>>;

const emptyDraft = (country: string): Draft => ({ name: "", country, city: "", phone: "", email: "", website: "" });
const toDraft = (item: Distributor): Draft => ({
  name: item.name,
  country: item.country,
  city: item.city ?? "",
  phone: item.phone ?? "",
  email: item.email ?? "",
  website: item.website ?? "",
});
const key = (item: { name: string; country: string }) => `${item.name.trim().toLowerCase()}|${item.country}`;

export function DistributorsEditor({
  distributors,
  onChange,
  defaultCountry,
}: {
  distributors: Distributor[];
  onChange: (next: Distributor[]) => void;
  defaultCountry: string;
}) {
  const labelId = useId();
  /** null: no form open; -1: adding; otherwise the index being edited. */
  const [editing, setEditing] = useState<number | null>(null);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-col gap-1">
        <p id={labelId} className="text-sm leading-[normal] font-medium text-text-strong">
          Distributors <span className="font-normal text-text-subtle">Optional</span>
        </p>
        <p className="text-[13px] leading-[normal] text-text-muted">Companies that sell your parts. Buyers see them on your store&apos;s Distributor list.</p>
      </div>
      {distributors.length > 0 ? (
        <ul aria-labelledby={labelId} className="flex flex-col divide-y divide-line rounded-[12px] border border-line">
          {distributors.map((item, index) =>
            editing === index ? (
              <li key={key(item)} className="p-3.5">
                <DistributorForm
                  initial={toDraft(item)}
                  taken={distributors.filter((_, other) => other !== index).map(key)}
                  submitLabel="Save"
                  onCancel={() => setEditing(null)}
                  onSubmit={(next) => {
                    onChange(distributors.map((current, other) => (other === index ? next : current)));
                    setEditing(null);
                  }}
                />
              </li>
            ) : (
              <li key={key(item)} className="flex items-center gap-3 px-3.5 py-2.5">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-sm font-medium text-text-strong">{item.name}</span>
                  <span className="truncate text-[13px] text-text-muted">
                    {[item.city, countryName(item.country)].filter(Boolean).join(", ")}
                    {[item.phone, item.email, item.website?.replace(/^https?:\/\//, "")].filter(Boolean).length > 0
                      ? ` · ${[item.phone, item.email, item.website?.replace(/^https?:\/\//, "")].filter(Boolean).join(" · ")}`
                      : ""}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label={`Edit ${item.name}`}
                  onClick={() => setEditing(index)}
                  disabled={editing !== null}
                  className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-surface hover:text-text-strong disabled:opacity-40", focusRing)}
                >
                  <Pencil aria-hidden className="size-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${item.name}`}
                  onClick={() => onChange(distributors.filter((_, other) => other !== index))}
                  disabled={editing !== null}
                  className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-surface hover:text-text-strong disabled:opacity-40", focusRing)}
                >
                  <X aria-hidden className="size-4" />
                </button>
              </li>
            ),
          )}
        </ul>
      ) : null}
      {editing === -1 ? (
        <div className="rounded-[12px] border border-line p-3.5">
          <DistributorForm
            initial={emptyDraft(defaultCountry)}
            taken={distributors.map(key)}
            submitLabel="Add"
            onCancel={() => setEditing(null)}
            onSubmit={(next) => {
              onChange([...distributors, next]);
              setEditing(null);
            }}
          />
        </div>
      ) : editing === null && distributors.length < DISTRIBUTOR_LIMITS.max ? (
        <button
          type="button"
          onClick={() => setEditing(-1)}
          className={cn(
            "self-start rounded-full border border-dashed border-line px-3.5 py-[7px] text-[13px] leading-[normal] font-medium text-text-muted hover:text-text-strong",
            focusRing,
          )}
        >
          + Add distributor
        </button>
      ) : null}
    </div>
  );
}

/** The add / edit fields. Not a <form>: it sits inside the profile form; Enter adds instead of saving the profile. */
function DistributorForm({
  initial,
  taken,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: Draft;
  taken: string[];
  submitLabel: string;
  onSubmit: (item: Distributor) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<Draft>(initial);
  const [errors, setErrors] = useState<DraftErrors>({});

  function submit() {
    const parsed = distributorSchema.safeParse(draft);
    if (!parsed.success) {
      const next: DraftErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof Draft;
        next[field] ??= field === "name" ? "Enter the company name (2 to 120 characters)" : field === "city" ? "Enter a city of 2 to 80 characters, or leave it empty" : issue.message;
      }
      setErrors(next);
      return;
    }
    if (taken.includes(key(parsed.data))) {
      setErrors({ name: "This distributor is already listed." });
      return;
    }
    onSubmit(parsed.data);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Enter" && (event.target as HTMLElement).tagName === "INPUT") {
      event.preventDefault();
      submit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
  }

  const field = (name: keyof Draft, label: string, props: { optional?: boolean; placeholder?: string; maxLength: number; type?: string; autoFocus?: boolean }) => (
    <FieldBlock id={`${id}-${name}`} label={label} optional={props.optional} error={errors[name]}>
      <input
        id={`${id}-${name}`}
        type={props.type ?? "text"}
        autoFocus={props.autoFocus}
        maxLength={props.maxLength}
        placeholder={props.placeholder}
        value={draft[name]}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={describedBy(`${id}-${name}`, errors[name])}
        onChange={(event) => {
          setDraft((current) => ({ ...current, [name]: event.target.value }));
          setErrors((current) => ({ ...current, [name]: undefined }));
        }}
        className={cn(inputClass, "h-11")}
      />
    </FieldBlock>
  );

  return (
    <div role="group" aria-label={`${submitLabel} distributor`} onKeyDown={onKeyDown} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {field("name", "Company name", { maxLength: 120, autoFocus: true, placeholder: "e.g. Muscat Hydraulics LLC" })}
        <FieldBlock id={`${id}-country`} label="Country" error={errors.country}>
          <div className="relative">
            <select
              id={`${id}-country`}
              value={draft.country}
              onChange={(event) => setDraft((current) => ({ ...current, country: event.target.value }))}
              className={cn(inputClass, "h-11 appearance-none pr-10")}
            >
              {COUNTRY_OPTIONS.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.name}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-text-muted" />
          </div>
        </FieldBlock>
        {field("city", "City", { optional: true, maxLength: 80, placeholder: "e.g. Sohar" })}
        {field("phone", "Phone", { optional: true, maxLength: 24, type: "tel", placeholder: "+968 9123 4567" })}
        {field("email", "Email", { optional: true, maxLength: 254, type: "email", placeholder: "sales@example.com" })}
        {field("website", "Website", { optional: true, maxLength: 200, placeholder: "example.com" })}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={cn("h-9 rounded-full px-4 text-sm font-medium text-text-muted hover:text-text-strong", focusRing)}>
          Cancel
        </button>
        <button type="button" onClick={submit} className={cn("h-9 rounded-full bg-side-accent px-4 text-sm font-semibold text-white hover:opacity-90", focusRing)}>
          {submitLabel}
        </button>
      </div>
    </div>
  );
}
