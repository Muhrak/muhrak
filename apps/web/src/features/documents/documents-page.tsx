"use client";

import { FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { STORE_DOCUMENT_LANGUAGE_LABELS, STORE_DOCUMENT_TYPE_LABELS, type StoreDocument } from "@/schemas";
import { PageTitle } from "@/components/layout/page-title";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/features/seller/confirm-dialog";
import { focusRing } from "@/features/seller/parts";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { dateLabel, fileSizeLabel, getOwnDocumentLink, useDeleteDocument, useOwnDocuments } from "./api";
import { DocumentDialog } from "./document-dialog";

/**
 * Seller Centre → Company → Documents (8 Dec 2026): the store's PUBLIC
 * documents, shown to buyers in the store's Data Room and on linked product
 * pages. Not the private verification files (Company → Verification).
 */
export function DocumentsPage() {
  const list = useOwnDocuments();
  const [editing, setEditing] = useState<StoreDocument | "new" | null>(null);
  const [deleting, setDeleting] = useState<StoreDocument | null>(null);
  const remove = useDeleteDocument();
  const toast = useToast();
  const items = list.data?.items ?? [];
  const max = list.data?.max ?? 50;
  const full = items.length >= max;

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-3">
        <PageTitle
          icon="file"
          section="Company"
          title="Documents"
          description="Catalogues, manuals, certificates and warranty terms for buyers."
          className="flex-1"
        />
        {items.length > 0 ? (
          <button
            type="button"
            disabled={full}
            title={full ? `You can keep up to ${max} documents` : undefined}
            onClick={() => setEditing("new")}
            className={cn(
              "flex h-[52px] w-fit items-center justify-center gap-2 rounded-full bg-side-accent px-7 text-base font-semibold whitespace-nowrap text-white hover:opacity-90 disabled:opacity-50",
              focusRing,
            )}
          >
            <Plus aria-hidden className="size-[18px]" strokeWidth={2.2} />
            Add document
          </button>
        ) : null}
      </div>

      <section aria-label="Your documents" className="flex flex-col gap-4 rounded-[24px] bg-panel px-4 py-[22px] shadow-raised sm:px-6">
        {list.isPending ? (
          <Spinner className="py-16" />
        ) : list.isError ? (
          <p role="alert" className="py-12 text-center text-[15px] text-text-muted">
            Could not load your documents. Please refresh the page.
          </p>
        ) : items.length === 0 ? (
          <EmptyState onAdd={() => setEditing("new")} />
        ) : (
          <>
            <div className="flex flex-col gap-1 leading-[normal]">
              <p className="text-lg font-medium text-text-strong">
                {items.length} {items.length === 1 ? "document" : "documents"}
              </p>
              <p className="text-[13px] text-text-subtle">
                Newest first · up to {max} · PDF, up to 10 MB each
              </p>
            </div>
            <DocumentTable items={items} onEdit={setEditing} onDelete={setDeleting} />
          </>
        )}
      </section>

      {editing ? <DocumentDialog document={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} /> : null}
      {deleting ? (
        <ConfirmDialog
          title="Delete this document?"
          confirmLabel="Delete"
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            const doc = deleting;
            setDeleting(null);
            remove.mutate(doc.id, {
              onSuccess: () => toast.success("Document deleted"),
              onError: (error) => toast.error(error instanceof ApiError ? error.message : "Could not delete the document. Please try again."),
            });
          }}
        >
          <p>
            <span className="font-medium text-text-strong">{deleting.title}</span> will be removed from your store&apos;s Data Room
            {deleting.products.length > 0 ? ` and from ${deleting.products.length} ${deleting.products.length === 1 ? "product" : "products"}` : ""}. Buyers will
            no longer be able to open it.
          </p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-14 text-center">
      <span className="flex size-14 items-center justify-center rounded-[16px] bg-surface text-text-muted">
        <FileText aria-hidden className="size-6" />
      </span>
      <p className="text-lg font-medium text-text-strong">No documents yet</p>
      <p className="max-w-[460px] text-[15px] leading-normal text-text-muted">
        Share PDF catalogues, manuals, certificates and warranty terms with buyers. They appear in your store&apos;s Data Room, and on the product pages you link
        them to.
      </p>
      <button
        type="button"
        onClick={onAdd}
        className={cn("mt-1 flex items-center gap-2 rounded-full bg-side-accent px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90", focusRing)}
      >
        <Plus aria-hidden className="size-4" strokeWidth={2.2} />
        Add your first document
      </button>
    </div>
  );
}

function DocumentTable({ items, onEdit, onDelete }: { items: StoreDocument[]; onEdit: (doc: StoreDocument) => void; onDelete: (doc: StoreDocument) => void }) {
  const [opening, setOpening] = useState<string | null>(null);
  const toast = useToast();

  /** Open the seller's own file through a 5-minute link (tab opened inside the click, for pop-up blockers). */
  async function open(doc: StoreDocument) {
    setOpening(doc.id);
    const tab = window.open("", "_blank");
    try {
      const link = await getOwnDocumentLink(doc.id);
      if (!link.url.startsWith("https://")) throw new Error("Unexpected link");
      if (tab) {
        tab.opener = null;
        tab.location.replace(link.url);
      } else {
        window.location.assign(link.url);
      }
    } catch (error) {
      tab?.close();
      toast.error(error instanceof ApiError ? error.message : "Could not open the document. Please try again.");
    } finally {
      setOpening(null);
    }
  }

  const head = "px-3 py-2.5 text-left text-xs font-medium tracking-[0.02em] whitespace-nowrap text-text-subtle";
  return (
    <div className="-mx-4 overflow-x-auto sm:mx-0">
      <table className="w-full min-w-[720px] border-collapse">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={cn(head, "pl-4 sm:pl-3")}>
              Title
            </th>
            <th scope="col" className={head}>
              Type
            </th>
            <th scope="col" className={head}>
              Language
            </th>
            <th scope="col" className={head}>
              Products
            </th>
            <th scope="col" className={head}>
              Size
            </th>
            <th scope="col" className={head}>
              Added
            </th>
            <th scope="col" className={cn(head, "text-right")}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((doc) => (
            <tr key={doc.id} className="border-b border-line last:border-0">
              <td className="max-w-[320px] py-3 pr-3 pl-4 sm:pl-3">
                <button
                  type="button"
                  onClick={() => void open(doc)}
                  disabled={opening === doc.id}
                  className={cn("flex max-w-full items-center gap-3 rounded-[8px] text-left disabled:opacity-60", focusRing)}
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-surface text-text-body">
                    {opening === doc.id ? <Spinner size={16} label="Opening" /> : <FileText aria-hidden className="size-[17px]" />}
                  </span>
                  <span className="flex min-w-0 flex-col gap-0.5 leading-[normal]">
                    <span className="truncate text-sm font-medium text-text-strong hover:underline">{doc.title}</span>
                    <span className="truncate text-xs text-text-subtle">{doc.fileName}</span>
                  </span>
                </button>
              </td>
              <td className="px-3 py-3">
                <TypeBadge type={doc.type} />
              </td>
              <td className="px-3 py-3 text-sm whitespace-nowrap text-text-body">{STORE_DOCUMENT_LANGUAGE_LABELS[doc.language]}</td>
              <td className="px-3 py-3 text-sm whitespace-nowrap text-text-body">
                <span title={doc.products.map((product) => product.name).join(", ") || undefined}>{doc.products.length}</span>
              </td>
              <td className="px-3 py-3 text-sm whitespace-nowrap text-text-body">{fileSizeLabel(doc.sizeBytes)}</td>
              <td className="px-3 py-3 text-sm whitespace-nowrap text-text-body">{dateLabel(doc.createdAt)}</td>
              <td className="py-3 pr-4 pl-3 sm:pr-3">
                <div className="flex justify-end gap-1">
                  <IconButton label={`Edit ${doc.title}`} onClick={() => onEdit(doc)}>
                    <Pencil aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton label={`Delete ${doc.title}`} onClick={() => onDelete(doc)} danger>
                    <Trash2 aria-hidden className="size-4" />
                  </IconButton>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TypeBadge({ type }: { type: StoreDocument["type"] }) {
  return (
    <span className="inline-flex h-6 items-center rounded-full bg-surface px-2.5 text-xs font-medium whitespace-nowrap text-text-body">
      {STORE_DOCUMENT_TYPE_LABELS[type]}
    </span>
  );
}

function IconButton({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label.split(" ")[0]}
      onClick={onClick}
      className={cn(
        "flex size-9 items-center justify-center rounded-full text-text-muted hover:bg-black/5",
        danger ? "hover:text-destructive" : "hover:text-text-strong",
        focusRing,
      )}
    >
      {children}
    </button>
  );
}
