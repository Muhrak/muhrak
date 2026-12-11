"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ExternalLink, Eye, EyeOff, ImageUp } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { formatMoney, ISO_COUNTRY_CODES, managedManufacturerInputSchema, type AdminManufacturerDetail, type ProductListFilter, type ProductStatusAction } from "@/schemas";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { AdminPageHeader } from "../page-header";
import { Avatar, focusRing, formatDate, Panel } from "../sellers/parts";
import { useCreateManufacturer, useManufacturer, useManufacturerProducts, useProductStatus, useSetHidden, useUpdateManufacturer, useUploadLogo } from "./api";
import { primaryButton, secondaryButton } from "./manufacturers-page";

/**
 * One Muhrak-managed manufacturer (11 Dec 2026): its details (what the
 * company never gave stays empty; buyers see "Not available"), logo,
 * Hide / Show on the buyer side, and its products (publish, unpublish,
 * archive). `id` null = Add manufacturer.
 */

const formSchema = z.object({
  companyName: z.string(),
  website: z.string(),
  phone: z.string(),
  country: z.string(),
  city: z.string(),
  brands: z.string(),
  about: z.string(),
});
type FormValues = z.infer<typeof formSchema>;

function toForm(detail?: AdminManufacturerDetail): FormValues {
  return {
    companyName: detail?.companyName ?? "",
    website: detail?.website ?? "",
    phone: detail?.phone ?? "",
    country: detail?.country ?? "",
    city: detail?.city ?? "",
    brands: detail?.brands.join(", ") ?? "",
    about: detail?.about ?? "",
  };
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const countryName = (code: string) => {
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
};

export function ManufacturerPage({ id }: { id: string | null }) {
  const detail = useManufacturer(id);
  if (id === null) return <Editor detail={undefined} />;
  if (detail.isPending) return <Spinner className="py-24" />;
  if (detail.isError) {
    const missing = detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <p role="alert" className="py-16 text-center text-sm text-text-muted">
        {missing ? "This manufacturer does not exist, or is not one Muhrak manages." : "Could not load this manufacturer. Reload the page."}
      </p>
    );
  }
  return <Editor detail={detail.data.manufacturer} />;
}

function Editor({ detail }: { detail: AdminManufacturerDetail | undefined }) {
  const router = useRouter();
  const toast = useToast();
  const create = useCreateManufacturer();
  const update = useUpdateManufacturer(detail?.id ?? "");
  const [serverError, setServerError] = useState<string | null>(null);
  const countries = useMemo(() => [...ISO_COUNTRY_CODES].map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name)), []);
  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: toForm(detail) });
  const { register, handleSubmit, reset, setError, formState } = form;

  useEffect(() => reset(toForm(detail)), [detail, reset]);

  async function save(values: FormValues) {
    setServerError(null);
    const input = {
      ...values,
      brands: values.brands
        .split(",")
        .map((brand) => brand.trim())
        .filter(Boolean),
    };
    // The API's own rules, checked here first so each field shows its message.
    const parsed = managedManufacturerInputSchema.safeParse(input);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) setError(String(issue.path[0] ?? "companyName") as keyof FormValues, { message: issue.message });
      return;
    }
    try {
      if (detail) {
        await update.mutateAsync(input);
        toast.success("Saved");
      } else {
        const result = await create.mutateAsync(input);
        router.replace(`/admin/manufacturers/${result.manufacturer.id}`);
      }
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : "Could not save. Try again.");
    }
  }

  const busy = formState.isSubmitting;
  return (
    <>
      <Link href="/admin/manufacturers" className={cn("inline-flex items-center gap-1.5 self-start rounded-sm text-sm text-text-muted hover:text-text-strong", focusRing)}>
        <ArrowLeft aria-hidden className="size-4" /> Manufacturers
      </Link>
      <AdminPageHeader
        title={detail ? detail.companyName : "Add manufacturer"}
        description={detail ? `Listed by Muhrak · added ${formatDate(detail.createdAt)}${detail.importKey ? ` · imported (${detail.importKey})` : ""}` : "A manufacturer Muhrak lists itself. Only the name is required; anything else left empty shows as Not available."}
      >
        {detail ? <Visibility detail={detail} /> : null}
      </AdminPageHeader>

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <Panel label="Details" className="gap-5">
          <h2 className="text-xl leading-[normal] font-medium text-text-strong">Details</h2>
          <form onSubmit={handleSubmit(save)} noValidate className="flex flex-col gap-4">
            <Field label="Company name" error={formState.errors.companyName?.message}>
              <input {...register("companyName")} maxLength={120} className={inputClass} />
            </Field>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Website" hint="Optional" error={formState.errors.website?.message}>
                <input {...register("website")} maxLength={200} placeholder="example.com" className={inputClass} />
              </Field>
              <Field label="Phone" hint="Optional, international format" error={formState.errors.phone?.message}>
                <input {...register("phone")} maxLength={24} placeholder="+82 2 1234 5678" className={inputClass} />
              </Field>
              <Field label="Country" hint="Optional" error={formState.errors.country?.message}>
                <select {...register("country")} className={inputClass}>
                  <option value="">Not available</option>
                  {countries.map((country) => (
                    <option key={country.code} value={country.code}>
                      {country.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="City" hint="Optional" error={formState.errors.city?.message}>
                <input {...register("city")} maxLength={80} className={inputClass} />
              </Field>
            </div>
            <Field label="Brands" hint="Optional, separated by commas (up to 20)" error={formState.errors.brands?.message}>
              <input {...register("brands")} maxLength={900} className={inputClass} />
            </Field>
            <Field label="About" hint="Optional, plain text" error={formState.errors.about?.message}>
              <textarea {...register("about")} rows={7} maxLength={2000} className={cn(inputClass, "h-auto py-3 leading-relaxed")} />
            </Field>
            {serverError ? (
              <p role="alert" className="text-sm text-destructive">
                {serverError}
              </p>
            ) : null}
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className={cn(primaryButton, focusRing)}>
                {busy ? "Saving…" : detail ? "Save changes" : "Add manufacturer"}
              </button>
              {!detail ? (
                <Link href="/admin/manufacturers" className={cn(secondaryButton, focusRing)}>
                  Back
                </Link>
              ) : null}
            </div>
          </form>
        </Panel>
        {detail ? <Logo detail={detail} /> : null}
      </div>
      {detail ? <Products detail={detail} /> : null}
    </>
  );
}

function Visibility({ detail }: { detail: AdminManufacturerDetail }) {
  const setHidden = useSetHidden(detail.id);
  const toast = useToast();
  return (
    <div className="flex flex-wrap gap-2">
      {!detail.hidden ? (
        <a href={`/sellers/${detail.id}`} target="_blank" rel="noopener noreferrer" className={cn(secondaryButton, focusRing)}>
          <ExternalLink aria-hidden className="size-4" /> Store page
        </a>
      ) : null}
      <button
        type="button"
        disabled={setHidden.isPending}
        onClick={() =>
          setHidden.mutate(!detail.hidden, {
            onSuccess: () => toast.success(detail.hidden ? "Shown to buyers again" : "Hidden from buyers"),
            onError: (error) => toast.error(error instanceof ApiError ? error.message : "Could not change it. Try again."),
          })
        }
        className={cn(secondaryButton, focusRing)}
      >
        {detail.hidden ? <Eye aria-hidden className="size-4" /> : <EyeOff aria-hidden className="size-4" />}
        {detail.hidden ? "Show to buyers" : "Hide from buyers"}
      </button>
    </div>
  );
}

function Logo({ detail }: { detail: AdminManufacturerDetail }) {
  const upload = useUploadLogo(detail.id);
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  return (
    <Panel label="Logo" className="h-fit items-start gap-4">
      <h2 className="text-xl leading-[normal] font-medium text-text-strong">Logo</h2>
      <div className="flex size-[120px] items-center justify-center overflow-hidden rounded-[24px] border border-line bg-white">
        {detail.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- public logo from storage
          <img src={detail.logoUrl} alt={`${detail.companyName} logo`} className="size-full object-contain p-2" />
        ) : (
          <Avatar name={detail.companyName} />
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          upload.mutate(file, {
            onSuccess: () => toast.success("Logo saved"),
            onError: (error) => toast.error(error instanceof ApiError ? error.message : "Could not upload the logo."),
          });
        }}
      />
      <button type="button" disabled={upload.isPending} onClick={() => input.current?.click()} className={cn(secondaryButton, focusRing)}>
        <ImageUp aria-hidden className="size-4" />
        {upload.isPending ? "Uploading…" : detail.logoUrl ? "Replace logo" : "Upload logo"}
      </button>
      <p className="text-[13px] text-text-subtle">PNG, JPG or WebP. Checked and resized by Muhrak.</p>
    </Panel>
  );
}

const FILTERS: { id: ProductListFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "published", label: "Live" },
  { id: "draft", label: "Drafts" },
  { id: "archived", label: "Archived" },
];

const ACTIONS: Record<string, { action: ProductStatusAction; label: string }[]> = {
  published: [
    { action: "unpublish", label: "Unpublish" },
    { action: "archive", label: "Archive" },
  ],
  draft: [
    { action: "publish", label: "Publish" },
    { action: "archive", label: "Archive" },
  ],
  archived: [{ action: "restore", label: "Restore" }],
};

function Products({ detail }: { detail: AdminManufacturerDetail }) {
  const [filter, setFilter] = useState<ProductListFilter>("all");
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const cursor = cursors.at(-1) ?? null;
  const list = useManufacturerProducts(detail.id, filter, cursor);
  const status = useProductStatus(detail.id);
  const toast = useToast();
  const data = list.data;

  return (
    <Panel label="Products" className="gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-xl leading-[normal] font-medium text-text-strong">Products</h2>
        <div role="tablist" aria-label="Filter products" className="flex flex-wrap gap-1 rounded-full bg-surface p-1">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filter === item.id}
              onClick={() => {
                setFilter(item.id);
                setCursors([null]);
              }}
              className={cn("rounded-full px-3.5 py-1.5 text-[13px] font-medium", filter === item.id ? "bg-sidebar-bg text-white" : "text-text-muted hover:text-text-strong", focusRing)}
            >
              {item.label}
              {data ? <span className="ml-1.5 opacity-70">{data.counts[item.id] ?? 0}</span> : null}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left leading-[normal]">
          <thead>
            <tr className="text-xs font-medium tracking-[0.06em] text-text-subtle uppercase">
              <th className="pb-2.5 font-medium">Product</th>
              <th className="pb-2.5 font-medium">Category</th>
              <th className="pb-2.5 font-medium">Price</th>
              <th className="pb-2.5 font-medium">Status</th>
              <th className="pb-2.5 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((product) => (
              <tr key={product.id} className="h-16 border-t border-line text-sm text-text-body">
                <td className="py-2 pr-4">
                  <span className="flex items-center gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-line bg-white">
                      {product.coverThumbUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- public product photo
                        <img src={product.coverThumbUrl} alt="" className="size-full object-contain" />
                      ) : (
                        <span className="text-[10px] text-text-subtle">No photo</span>
                      )}
                    </span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      {product.status === "published" ? (
                        <a href={`/sellers/${detail.id}/products/${product.id}`} target="_blank" rel="noopener noreferrer" className={cn("line-clamp-2 rounded-sm font-medium text-text-strong hover:underline", focusRing)}>
                          {product.name}
                        </a>
                      ) : (
                        <span className="line-clamp-2 font-medium text-text-strong">{product.name}</span>
                      )}
                      {product.partNumber ? <span className="text-[13px] text-text-subtle">{product.partNumber}</span> : null}
                    </span>
                  </span>
                </td>
                <td className="pr-4 text-text-muted">{product.categoryName}</td>
                <td className="pr-4 text-text-muted">{product.price ? formatMoney(product.price) : "On request"}</td>
                <td className="pr-4">{product.status === "published" ? "Live" : product.status === "draft" ? "Draft" : "Archived"}</td>
                <td className="text-right whitespace-nowrap">
                  {(ACTIONS[product.status] ?? []).map((item) => (
                    <button
                      key={item.action}
                      type="button"
                      disabled={status.isPending}
                      onClick={() =>
                        status.mutate(
                          { productId: product.id, action: item.action },
                          { onError: (error) => toast.error(error instanceof ApiError ? error.message : "Could not change it. Try again.") },
                        )
                      }
                      className={cn("ml-1.5 h-8 rounded-full border border-black/20 px-3 text-[13px] font-medium text-text-strong hover:bg-black/4 disabled:opacity-50", focusRing)}
                    >
                      {item.label}
                    </button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.isPending ? <Spinner className="py-10" /> : null}
        {list.isError ? (
          <p role="alert" className="py-6 text-sm text-destructive">
            Could not load products. Reload the page.
          </p>
        ) : null}
        {data && data.items.length === 0 ? <p className="py-6 text-sm text-text-muted">No products here.</p> : null}
      </div>
      <div className="flex justify-center gap-2">
        {cursors.length > 1 ? (
          <button type="button" onClick={() => setCursors(cursors.slice(0, -1))} className={cn(secondaryButton, "h-9", focusRing)}>
            Previous
          </button>
        ) : null}
        {data?.nextCursor ? (
          <button type="button" onClick={() => setCursors([...cursors, data.nextCursor])} className={cn(secondaryButton, "h-9", focusRing)}>
            Next
          </button>
        ) : null}
      </div>
    </Panel>
  );
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-text-strong">
        {label}
        {hint ? <span className="ml-1.5 font-normal text-text-subtle">{hint}</span> : null}
      </span>
      {children}
      {error ? <span className="text-[13px] text-destructive">{error}</span> : null}
    </label>
  );
}

const inputClass = cn("h-11 w-full rounded-[12px] border border-line bg-panel px-3.5 text-sm text-text-strong placeholder:text-text-subtle", focusRing);
