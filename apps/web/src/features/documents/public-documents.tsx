"use client";

import { ArrowUpRight, FileText } from "lucide-react";
import { useState } from "react";
import { STORE_DOCUMENT_LANGUAGE_LABELS, STORE_DOCUMENT_TYPE_LABELS, STORE_DOCUMENT_TYPES, type PublicStoreDocument, type StoreDocumentType } from "@/schemas";
import { Spinner } from "@/components/ui/spinner";
import { Chip, ChipRow, softCard, softFocus } from "@/features/storefront/soft";
import { cn } from "@/lib/utils";
import { fileSizeLabel, publicDocumentHref, useProductDocuments } from "./api";

/**
 * The buyer's view of a store's documents (8 Dec 2026): the store page's
 * Data Room tab and the product page's Documents section. Download opens the
 * PDF in a new tab through the API (it checks the store is live, then sends
 * the browser to a 5-minute link on the storage site). Each file once.
 */

/** Store page → Data Room: every document of the store, filterable by type. */
export function DataRoom({ sellerId, documents }: { sellerId: string; documents: PublicStoreDocument[] }) {
  const [type, setType] = useState<StoreDocumentType | null>(null);
  const present = STORE_DOCUMENT_TYPES.filter((item) => documents.some((doc) => doc.type === item));
  const shown = type ? documents.filter((doc) => doc.type === type) : documents;
  return (
    <div className="flex flex-col gap-5">
      {present.length > 1 ? (
        <nav aria-label="Filter documents by type">
          <ChipRow>
            <Chip size="sm" active={type === null} count={documents.length} onClick={() => setType(null)}>
              All
            </Chip>
            {present.map((item) => (
              <Chip key={item} size="sm" active={type === item} count={documents.filter((doc) => doc.type === item).length} onClick={() => setType(item)}>
                {STORE_DOCUMENT_TYPE_LABELS[item]}
              </Chip>
            ))}
          </ChipRow>
        </nav>
      ) : null}
      <ul className={cn("flex flex-col px-5 py-2 sm:px-7", softCard)}>
        {shown.map((doc) => (
          <DocumentRow key={doc.id} sellerId={sellerId} doc={doc} />
        ))}
      </ul>
    </div>
  );
}

/** Product page → Documents: only the documents linked to this product; nothing when there are none. */
export function ProductDocuments({ sellerId, productId }: { sellerId: string; productId: string }) {
  const query = useProductDocuments(sellerId, productId);
  if (query.isPending) return <Spinner className="py-2" size={18} label="Loading documents" />;
  const items = query.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="product-documents" className="flex flex-col gap-2">
      <h2 id="product-documents" className="text-[15px] font-medium text-ink">
        Documents
      </h2>
      <ul className="flex flex-col">
        {items.map((doc) => (
          <DocumentRow key={doc.id} sellerId={sellerId} doc={doc} compact />
        ))}
      </ul>
    </section>
  );
}

function DocumentRow({ sellerId, doc, compact = false }: { sellerId: string; doc: PublicStoreDocument; compact?: boolean }) {
  const meta = [STORE_DOCUMENT_TYPE_LABELS[doc.type], STORE_DOCUMENT_LANGUAGE_LABELS[doc.language], fileSizeLabel(doc.sizeBytes)].join(" · ");
  return (
    <li className={cn("flex items-center gap-3.5 border-b border-black/[0.06] last:border-0", compact ? "py-3" : "py-4")}>
      <span className={cn("flex shrink-0 items-center justify-center bg-[#f5f8fc] text-ink-secondary", compact ? "size-10 rounded-[12px]" : "size-12 rounded-[14px]")}>
        <FileText aria-hidden className={compact ? "size-[18px]" : "size-5"} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1 leading-[normal]">
        <span className={cn("text-ink", compact ? "text-[15px]" : "text-base font-medium")}>{doc.title}</span>
        <span className="text-[13px] text-ink-tertiary">{meta}</span>
      </span>
      <a
        href={publicDocumentHref(sellerId, doc.id)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Download ${doc.title} (PDF, opens in a new tab)`}
        className={cn(
          "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-black/[0.055] px-4 text-[14px] font-medium text-ink-secondary hover:bg-black/[0.09]",
          softFocus,
        )}
      >
        Download
        <ArrowUpRight aria-hidden className="size-4" />
      </a>
    </li>
  );
}
