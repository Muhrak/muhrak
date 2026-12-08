"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, ChevronDown, FileText, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  STORE_DOCUMENT_LANGUAGES,
  STORE_DOCUMENT_LANGUAGE_LABELS,
  STORE_DOCUMENT_MAX_PRODUCTS,
  STORE_DOCUMENT_TYPES,
  STORE_DOCUMENT_TYPE_LABELS,
  storeDocumentLanguageSchema,
  storeDocumentTitleSchema,
  storeDocumentTypeSchema,
  type StoreDocument,
} from "@/schemas";
import { useBackdropClose } from "@/components/ui/use-backdrop-close";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { useProductList } from "@/features/catalog/api";
import { describedBy, FieldBlock, focusRing, inputClass } from "@/features/seller/parts";
import { acceptFor, checkFile, describeRules, uploadFile } from "@/features/upload/upload-file";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { fileSizeLabel, useCreateDocument, useUpdateDocument } from "./api";

const formSchema = z.object({
  title: storeDocumentTitleSchema,
  type: storeDocumentTypeSchema,
  language: storeDocumentLanguageSchema,
});
type FormValues = z.infer<typeof formSchema>;

type Picked = { id: string; name: string };

/**
 * Add a store document, or edit one (Documents page, Edit product page).
 * Add: file + title + type + language + products. Edit: everything but the
 * file (to replace a file, delete the document and add the new one).
 * `preselect` ticks a product (Edit product page → "Upload new").
 */
export function DocumentDialog({
  document,
  preselect,
  onClose,
  onSaved,
}: {
  document?: StoreDocument;
  preselect?: Picked;
  onClose: () => void;
  onSaved?: (document: StoreDocument) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdrop = useBackdropClose(ref);
  const toast = useToast();
  const create = useCreateDocument();
  const update = useUpdateDocument();
  const id = useId();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [uploading, setUploading] = useState(false);
  const [products, setProducts] = useState<Picked[]>(() => document?.products ?? (preselect ? [preselect] : []));
  // A file already sent: a retry after a failed save does not upload it again.
  const uploaded = useRef<{ file: File; id: string } | null>(null);
  const busy = uploading || create.isPending || update.isPending;

  const {
    register,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { title: document?.title ?? "", type: document?.type ?? "catalogue", language: document?.language ?? "en" },
  });

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!chosen) return;
    const problem = checkFile("store_document", chosen);
    setFileError(problem ?? undefined);
    setFormError(undefined);
    setFile(problem ? null : chosen);
    // A title to start from: the file name without ".pdf".
    if (!problem && !getValues("title").trim()) {
      setValue("title", chosen.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 120), { shouldValidate: true });
    }
  }

  async function save(values: FormValues) {
    setFormError(undefined);
    const productIds = products.map((product) => product.id);
    try {
      let saved: StoreDocument;
      if (document) {
        saved = await update.mutateAsync({ id: document.id, input: { ...values, productIds } });
        toast.success("Document saved");
      } else {
        if (!file) {
          setFileError("Choose a PDF file.");
          return;
        }
        let uploadId = uploaded.current?.file === file ? uploaded.current.id : null;
        if (!uploadId) {
          setUploading(true);
          uploadId = await uploadFile("seller", "store_document", file);
          uploaded.current = { file, id: uploadId };
          setUploading(false);
        }
        saved = await create.mutateAsync({ uploadId, fileName: file.name, productIds, ...values });
        toast.success("Document added", "Buyers can open it in your store's Data Room.");
      }
      onSaved?.(saved);
      ref.current?.close();
    } catch (error) {
      setUploading(false);
      setFormError(error instanceof ApiError ? error.message : "Could not save the document. Please try again.");
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      onClose={onClose}
      {...backdrop}
      className="m-auto max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] max-w-[560px] overflow-y-auto rounded-[24px] border border-black/8 bg-panel p-0 font-portal text-text-strong shadow-[0_30px_80px_rgba(10,11,18,0.18)] backdrop:bg-[rgba(10,11,18,0.45)]"
    >
      <form
        onSubmit={(event) => {
          // React events bubble through portals: never let this submit reach a form around the dialog (Edit product).
          event.stopPropagation();
          void handleSubmit(save)(event);
        }}
        noValidate className="flex flex-col gap-5 p-6">
        <div className="flex items-start gap-3">
          <h2 id={`${id}-title`} className="flex-1 text-xl leading-[normal] font-medium">
            {document ? "Edit document" : "Add document"}
          </h2>
          <button
            type="button"
            aria-label="Close"
            disabled={busy}
            onClick={() => ref.current?.close()}
            className={cn("-mt-1 -mr-2 flex size-9 items-center justify-center rounded-full text-text-muted hover:bg-black/4 disabled:opacity-50", focusRing)}
          >
            <X aria-hidden className="size-[18px]" />
          </button>
        </div>

        {document ? (
          <div className="flex items-center gap-3 rounded-[14px] bg-surface px-4 py-3">
            <FileText aria-hidden className="size-5 shrink-0 text-text-muted" />
            <div className="flex min-w-0 flex-col gap-0.5 leading-[normal]">
              <span className="truncate text-sm font-medium">{document.fileName}</span>
              <span className="text-[13px] text-text-muted">{fileSizeLabel(document.sizeBytes)} · to change the file, add a new document</span>
            </div>
          </div>
        ) : (
          <FieldBlock id={`${id}-file`} label="File" error={fileError} hint={describeRules("store_document")}>
            <label
              htmlFor={`${id}-file`}
              className={cn(
                "flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[12px] border border-dashed border-line bg-panel px-4 py-3 hover:bg-black/2 has-focus-visible:ring-3 has-focus-visible:ring-brand-blue/40",
                fileError && "border-destructive",
              )}
            >
              <FileText aria-hidden className="size-5 shrink-0 text-text-muted" />
              <span className="min-w-0 flex-1 truncate text-[15px] leading-[normal]">
                {file ? (
                  <>
                    <span className="font-medium">{file.name}</span> <span className="text-text-muted">· {fileSizeLabel(file.size)}</span>
                  </>
                ) : (
                  <span className="text-text-subtle">Choose a PDF</span>
                )}
              </span>
              <span className="text-sm font-medium text-side-accent">{file ? "Change" : "Browse"}</span>
              <input
                id={`${id}-file`}
                type="file"
                accept={acceptFor("store_document")}
                disabled={busy}
                onChange={chooseFile}
                aria-describedby={describedBy(`${id}-file`, fileError, describeRules("store_document"))}
                className="sr-only"
              />
            </label>
          </FieldBlock>
        )}

        <FieldBlock id={`${id}-name`} label="Title" error={errors.title?.message}>
          <input
            id={`${id}-name`}
            maxLength={120}
            placeholder="e.g. Hydraulic breaker catalogue 2026"
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={describedBy(`${id}-name`, errors.title?.message)}
            className={inputClass}
            {...register("title")}
          />
        </FieldBlock>

        <div className="flex flex-col gap-4 sm:flex-row">
          <SelectField id={`${id}-type`} label="Type" {...register("type")}>
            {STORE_DOCUMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {STORE_DOCUMENT_TYPE_LABELS[type]}
              </option>
            ))}
          </SelectField>
          <SelectField id={`${id}-language`} label="Language" {...register("language")}>
            {STORE_DOCUMENT_LANGUAGES.map((language) => (
              <option key={language} value={language}>
                {STORE_DOCUMENT_LANGUAGE_LABELS[language]}
              </option>
            ))}
          </SelectField>
        </div>

        <ProductPicker value={products} onChange={setProducts} disabled={busy} />

        {formError ? (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => ref.current?.close()}
            className={cn("h-11 rounded-full border border-line px-5 text-[15px] font-medium text-text-strong hover:bg-black/4 disabled:opacity-50", focusRing)}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className={cn("flex h-11 items-center gap-2 rounded-full bg-side-accent px-6 text-[15px] font-semibold text-white hover:opacity-90 disabled:opacity-60", focusRing)}
          >
            {busy ? <Spinner size={16} className="text-white" label="Saving" /> : null}
            {uploading ? "Uploading…" : busy ? "Saving…" : document ? "Save" : "Add document"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function SelectField({ id, label, children, ...rest }: { id: string; label: string } & React.ComponentProps<"select">) {
  return (
    <FieldBlock id={id} label={label}>
      <div className="relative">
        <select id={id} className={cn(inputClass, "appearance-none pr-11")} {...rest}>
          {children}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-text-muted" />
      </div>
    </FieldBlock>
  );
}

/** Searchable multi-select of the seller's own products (optional). */
function ProductPicker({ value, onChange, disabled }: { value: Picked[]; onChange: (next: Picked[]) => void; disabled: boolean }) {
  const id = useId();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const list = useProductList("all", query);
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const chosen = new Set(value.map((product) => product.id));

  function toggle(product: Picked) {
    if (chosen.has(product.id)) onChange(value.filter((item) => item.id !== product.id));
    else if (value.length < STORE_DOCUMENT_MAX_PRODUCTS) onChange([...value, product]);
  }

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`${id}-search`} className="flex items-center gap-1.5 leading-[normal]">
        <span className="text-sm font-medium text-text-strong">Products</span>
        <span className="text-[13px] text-text-subtle">Optional</span>
      </label>
      {value.length > 0 ? (
        <ul aria-label="Linked products" className="flex flex-wrap gap-2">
          {value.map((product) => (
            <li key={product.id} className="flex h-8 max-w-full items-center gap-1 rounded-full bg-surface pr-1 pl-3 text-[13px] leading-[normal]">
              <span className="truncate">{product.name}</span>
              <button
                type="button"
                disabled={disabled}
                aria-label={`Remove ${product.name}`}
                onClick={() => toggle(product)}
                className={cn("flex size-6 items-center justify-center rounded-full text-text-muted hover:bg-black/6 hover:text-text-strong", focusRing)}
              >
                <X aria-hidden className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-col overflow-hidden rounded-[12px] border border-line">
        <div className="relative flex items-center border-b border-line">
          <Search aria-hidden className="pointer-events-none absolute left-3.5 size-4 text-text-subtle" />
          <input
            id={`${id}-search`}
            type="search"
            value={search}
            maxLength={60}
            disabled={disabled}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search your products by name or part number"
            className="h-11 w-full bg-panel pr-4 pl-10 text-sm text-text-strong outline-none placeholder:text-text-subtle"
          />
        </div>
        <ul aria-label="Your products" className="max-h-[200px] overflow-y-auto">
          {list.isPending ? (
            <li className="py-5">
              <Spinner size={18} />
            </li>
          ) : items.length === 0 ? (
            <li className="px-4 py-4 text-[13px] text-text-muted">{query ? "No products match." : "You have no products yet."}</li>
          ) : (
            items.map((product) => {
              const on = chosen.has(product.id);
              return (
                <li key={product.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    disabled={disabled}
                    onClick={() => toggle({ id: product.id, name: product.name })}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-black/3 focus-visible:bg-black/4 focus-visible:outline-none"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border",
                        on ? "border-side-accent bg-side-accent text-white" : "border-line bg-panel",
                      )}
                    >
                      {on ? <Check className="size-3" strokeWidth={3} /> : null}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm leading-[normal]">{product.name}</span>
                    {product.partNumber ? <span className="shrink-0 text-xs text-text-subtle">{product.partNumber}</span> : null}
                  </button>
                </li>
              );
            })
          )}
          {list.hasNextPage ? (
            <li>
              <button
                type="button"
                onClick={() => void list.fetchNextPage()}
                disabled={list.isFetchingNextPage}
                className="w-full px-4 py-2.5 text-left text-[13px] font-medium text-side-accent hover:bg-black/3"
              >
                {list.isFetchingNextPage ? "Loading…" : "Show more"}
              </button>
            </li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}
