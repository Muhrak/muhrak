"use client";

import { Check, FileText, Plus, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { STORE_DOCUMENT_LANGUAGE_LABELS, STORE_DOCUMENT_TYPE_LABELS, type StoreDocument } from "@/schemas";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { useBackdropClose } from "@/components/ui/use-backdrop-close";
import { focusRing } from "@/features/seller/parts";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useLinkDocument, useOwnDocuments } from "./api";
import { DocumentDialog } from "./document-dialog";

/**
 * Edit product → "Documents" card (8 Dec 2026): the store documents linked to
 * this product. Linking and unlinking save at once (no unsaved changes);
 * unlinking keeps the document in the Data Room. The dialogs are portalled
 * to <body>: this card sits inside the product <form>, and forms cannot nest.
 */
export function ProductDocumentsCard({ product }: { product: { id: string; name: string } | null }) {
  const list = useOwnDocuments();
  const linkMutation = useLinkDocument();
  const toast = useToast();
  const [dialog, setDialog] = useState<"attach" | "upload" | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const all = list.data?.items ?? [];
  const linked = product ? all.filter((doc) => doc.products.some((item) => item.id === product.id)) : [];

  function setLinked(doc: StoreDocument, on: boolean) {
    if (!product) return;
    setBusyId(doc.id);
    linkMutation.mutate(
      { id: doc.id, productId: product.id, linked: on },
      {
        onError: (error) => toast.error(error instanceof ApiError ? error.message : "Could not save. Please try again."),
        onSettled: () => setBusyId(null),
      },
    );
  }

  const ghost = cn(
    "flex h-10 items-center gap-2 rounded-full border border-line px-4 text-sm font-medium text-text-strong hover:bg-black/4 disabled:opacity-50",
    focusRing,
  );

  return (
    <section aria-labelledby="product-documents" className="flex flex-col gap-4 rounded-[24px] bg-panel px-5 pt-7 pb-[30px] shadow-raised sm:px-[30px]">
      <div className="flex flex-col gap-1 leading-[normal]">
        <h2 id="product-documents" className="flex items-center gap-1.5 text-xl font-medium text-text-strong">
          Documents <span className="text-[13px] font-normal text-text-subtle">Optional</span>
        </h2>
        <p className="text-sm text-text-muted">Manuals, catalogues or certificates for this part. Buyers can open them on the product page.</p>
      </div>

      {!product ? (
        <p className="rounded-[14px] bg-surface px-4 py-3 text-sm text-text-muted">Save the product first, then attach documents to it.</p>
      ) : list.isPending ? (
        <Spinner className="py-4" />
      ) : (
        <>
          {linked.length > 0 ? (
            <ul className="flex flex-col">
              {linked.map((doc) => (
                <li key={doc.id} className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-surface text-text-body">
                    <FileText aria-hidden className="size-[17px]" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-[normal]">
                    <span className="truncate text-sm font-medium text-text-strong">{doc.title}</span>
                    <span className="text-xs text-text-subtle">
                      {STORE_DOCUMENT_TYPE_LABELS[doc.type]} · {STORE_DOCUMENT_LANGUAGE_LABELS[doc.language]}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Unlink ${doc.title}`}
                    title="Unlink (the document stays in your Data Room)"
                    disabled={busyId === doc.id}
                    onClick={() => setLinked(doc, false)}
                    className={cn("flex size-9 items-center justify-center rounded-full text-text-muted hover:bg-black/5 hover:text-text-strong disabled:opacity-50", focusRing)}
                  >
                    {busyId === doc.id ? <Spinner size={15} label="Saving" /> : <X aria-hidden className="size-4" />}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">No documents linked yet.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={ghost} disabled={all.length === 0} title={all.length === 0 ? "You have no documents yet" : undefined} onClick={() => setDialog("attach")}>
              <Plus aria-hidden className="size-4" />
              Attach existing
            </button>
            <button type="button" className={ghost} onClick={() => setDialog("upload")}>
              <Upload aria-hidden className="size-4" />
              Upload new
            </button>
          </div>
        </>
      )}

      {product && dialog === "upload"
        ? createPortal(<DocumentDialog preselect={product} onClose={() => setDialog(null)} />, document.body)
        : null}
      {product && dialog === "attach"
        ? createPortal(<AttachDialog documents={all} productId={product.id} busyId={busyId} onToggle={setLinked} onClose={() => setDialog(null)} />, document.body)
        : null}
    </section>
  );
}

/** Pick from the seller's documents: each click links or unlinks at once. */
function AttachDialog({
  documents,
  productId,
  busyId,
  onToggle,
  onClose,
}: {
  documents: StoreDocument[];
  productId: string;
  busyId: string | null;
  onToggle: (doc: StoreDocument, on: boolean) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdrop = useBackdropClose(ref);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="attach-documents-title"
      onClose={onClose}
      {...backdrop}
      className="m-auto max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] max-w-[520px] overflow-hidden rounded-[24px] border border-black/8 bg-panel p-0 font-portal text-text-strong shadow-[0_30px_80px_rgba(10,11,18,0.18)] backdrop:bg-[rgba(10,11,18,0.45)]"
    >
      <div className="flex max-h-[calc(100dvh-32px)] flex-col gap-4 p-6">
        <div className="flex items-start gap-3">
          <div className="flex flex-1 flex-col gap-1 leading-[normal]">
            <h2 id="attach-documents-title" className="text-xl font-medium">
              Attach documents
            </h2>
            <p className="text-sm text-text-muted">Tick the documents that belong to this product.</p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => ref.current?.close()}
            className={cn("-mt-1 -mr-2 flex size-9 items-center justify-center rounded-full text-text-muted hover:bg-black/4", focusRing)}
          >
            <X aria-hidden className="size-[18px]" />
          </button>
        </div>
        <ul className="-mx-2 flex min-h-0 flex-col overflow-y-auto">
          {documents.map((doc) => {
            const on = doc.products.some((item) => item.id === productId);
            const busy = busyId === doc.id;
            return (
              <li key={doc.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  disabled={busy}
                  onClick={() => onToggle(doc, !on)}
                  className="flex w-full items-center gap-3 rounded-[12px] px-2 py-2.5 text-left hover:bg-black/3 focus-visible:bg-black/4 focus-visible:outline-none disabled:opacity-60"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border",
                      on ? "border-side-accent bg-side-accent text-white" : "border-line bg-panel",
                    )}
                  >
                    {busy ? <Spinner size={12} label="Saving" /> : on ? <Check className="size-3" strokeWidth={3} /> : null}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-[normal]">
                    <span className="truncate text-sm font-medium">{doc.title}</span>
                    <span className="text-xs text-text-subtle">
                      {STORE_DOCUMENT_TYPE_LABELS[doc.type]} · {STORE_DOCUMENT_LANGUAGE_LABELS[doc.language]}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className={cn("h-11 rounded-full bg-side-accent px-6 text-[15px] font-semibold text-white hover:opacity-90", focusRing)}
          >
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
