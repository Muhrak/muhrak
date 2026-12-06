"use client";

import {
  DOCUMENT_LABELS,
  GCC_COUNTRY_NAMES,
  type DocumentType,
  type SellerAccount,
  type SellerDocument,
} from "@/schemas";
import Link from "next/link";
import { useId, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Icon, type IconName } from "@/components/layout/icon";
import { FormError } from "@/features/auth/field";
import { acceptFor, checkFile, describeRules, uploadFile } from "@/features/upload/upload-file";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { getDocumentLink, useSellerAccount, useSubmitDocument, useSubmitForReview } from "./api";
import { DOCUMENT_STATUS, focusRing, initials, inputClass, StatusChip, type Tone, VERIFICATION_STATUS } from "./parts";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "./confirm-dialog";
import { COVER_SECTION_ID } from "./cover-photo";
import { PageLoader } from "@/components/ui/logo-loader";
import { FileCheck, FileUp, FileWarning, Hourglass } from "lucide-react";
import { VerifiedMark } from "@/features/storefront/soft";

/**
 * Figma "Seller – Verification" (396:6512), dark frame converted to the
 * light Seller Centre palette: status card, documents list, upload panel
 * and "Why verify".
 *
 * Verified sellers (developer decision, 21 Nov 2026): "Replace" first asks
 * for confirmation, then the new file goes to Muhrak as an update. The
 * company stays verified and the approved file stays in use until the
 * update is approved; a new bank proof pauses payouts until then.
 */

const NUMBER_LABEL: Record<DocumentType, { label: string; placeholder: string }> = {
  commercial_registration: { label: "CR number", placeholder: "e.g. 1234567" },
  vat_certificate: { label: "VAT number", placeholder: "e.g. OM1100012345" },
  owner_id: { label: "ID number", placeholder: "e.g. 12345678" },
  bank_proof: { label: "Bank and last 4 digits", placeholder: "e.g. Bank Muscat 2210" },
};

const MISSING_TEXT: Record<DocumentType, string> = {
  commercial_registration: "Your company's commercial registration (CR)",
  vat_certificate: "Needed because your company is VAT registered",
  owner_id: "National ID or passport of the owner",
  bank_proof: "A bank letter or statement in the company's name",
};

const BENEFITS = [
  "Verified badge on your store and products",
  "Rank higher when buyers search",
  "Buyers can see you are a real business",
  "Reply to quote requests from buyers across the Gulf",
];

export function Verification() {
  const account = useSellerAccount();
  if (account.isPending) {
    return <PageLoader label="Loading verification" />;
  }
  if (account.isError) {
    return <FormError message="Could not load your verification. Reload the page to try again." />;
  }
  return <VerificationView account={account.data} />;
}

function VerificationView({ account }: { account: SellerAccount }) {
  const { profile, documents, verification, documentUpdates, profileUpdate } = account;
  const submit = useSubmitForReview();
  const toast = useToast();
  const current = new Map(documents.map((doc) => [doc.type, doc]));
  const updates = new Map(documentUpdates.map((doc) => [doc.type, doc]));
  const [selected, setSelected] = useState<DocumentType>(
    verification.missingDocuments[0] ?? verification.requiredDocuments[0] ?? "commercial_registration",
  );
  const locked = verification.status === "pending";
  const verified = verification.status === "approved";
  const canChange = Boolean(profile) && !locked;
  const showSubmit = verification.status === "draft" || verification.status === "rejected";
  /** Verified: the document the seller confirmed replacing (the upload panel shows only after the alert). */
  const [confirmedType, setConfirmedType] = useState<DocumentType | null>(null);
  const [asking, setAsking] = useState<DocumentType | null>(null);
  // Asking to become VAT registered: the VAT certificate is needed for that review too.
  const rows =
    verified && profileUpdate?.status === "pending" && profileUpdate.vatRegistered && !verification.requiredDocuments.includes("vat_certificate")
      ? [...verification.requiredDocuments, "vat_certificate" as const]
      : verification.requiredDocuments;

  function startUpload(type: DocumentType) {
    if (verified) {
      setAsking(type);
      return;
    }
    setSelected(type);
  }

  return (
    <>
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-2 leading-[normal]">
          <h1 className="text-[28px] font-medium tracking-[-0.02em] text-text-strong sm:text-[40px]">Verification</h1>
          <p className="text-base text-text-muted">
            Documents that prove {profile?.companyName ?? "your company"} is a real business.
          </p>
        </div>
        {showSubmit ? (
          <button
            type="button"
            disabled={!verification.canSubmit || submit.isPending}
            onClick={() => submit.mutate(undefined, { onSuccess: () => toast.success("Sent for review.", "We email you when the Muhrak team has checked your documents.") })}
            className={cn(
              "flex h-[52px] items-center justify-center rounded-full bg-side-accent px-7 text-base font-semibold whitespace-nowrap text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50",
              focusRing,
            )}
          >
            {submit.isPending ? "Submitting…" : verification.status === "rejected" ? "Submit again" : "Submit for review"}
          </button>
        ) : null}
      </div>

      <FormError message={submit.error instanceof ApiError ? submit.error.message : submit.error ? "Could not submit. Please try again." : undefined} />

      {asking ? (
        <ConfirmDialog
          title={`Replace ${DOCUMENT_LABELS[asking]}?`}
          confirmLabel="Continue"
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            setConfirmedType(asking);
            setAsking(null);
          }}
        >
          <p>Your company stays verified. The Muhrak team reviews the new file before it replaces the current one.</p>
          <p>Until it is approved, your current document stays in use. We email you when the review is done.</p>
          {asking === "bank_proof" ? (
            <p className="rounded-[12px] bg-seller-orange/10 px-3.5 py-2.5 text-sm text-text-strong">
              Payouts to you are paused until the new bank details are approved. This protects your money if someone else gets into your account.
            </p>
          ) : null}
        </ConfirmDialog>
      ) : null}

      <StatusCard account={account} />

      <div className="flex flex-1 flex-col gap-5 lg:flex-row lg:items-stretch">
        <section aria-label="Documents" className="flex min-w-0 flex-1 flex-col rounded-[24px] bg-panel shadow-raised px-5 py-[22px] sm:px-6">
          <h2 className="pb-2.5 text-lg leading-[normal] font-medium text-text-strong">Documents</h2>
          <ul className="flex flex-col">
            {rows.map((type, index) => (
              <DocumentRow
                key={type}
                type={type}
                doc={current.get(type)}
                update={verified ? updates.get(type) : undefined}
                submitted={verification.status !== "draft"}
                divider={index > 0}
                canChange={canChange}
                onUpload={() => startUpload(type)}
              />
            ))}
          </ul>
        </section>

        <div className="flex w-full shrink-0 flex-col gap-5 lg:w-[360px]">
          {locked ? null : verified && !confirmedType ? (
            <section aria-label="Update a document" className="flex flex-col gap-2 rounded-[24px] bg-panel shadow-raised px-6 py-[22px]">
              <h2 className="text-lg leading-[normal] font-medium text-text-strong">Update a document</h2>
              <p className="text-sm leading-normal text-text-muted">
                Click Replace next to a document. Your company stays verified while Muhrak reviews the new file.
              </p>
            </section>
          ) : (
            <UploadPanel
              key={verified ? `update-${confirmedType}` : selected}
              type={verified && confirmedType ? confirmedType : selected}
              hasProfile={Boolean(profile)}
              replacing={current.has(verified && confirmedType ? confirmedType : selected)}
              asUpdate={verified}
              onDone={verified ? () => setConfirmedType(null) : undefined}
            />
          )}
          <section aria-label="Why verify" className="flex flex-1 flex-col gap-3 rounded-[24px] bg-panel shadow-raised px-6 py-[22px]">
            <h2 className="text-lg leading-[normal] font-medium text-text-strong">Why verify</h2>
            <ul className="flex flex-col gap-3">
              {BENEFITS.map((benefit) => (
                <li key={benefit} className="flex items-center gap-2.5 text-[13px] leading-[normal] text-text-body">
                  <Icon name="check-circle" className="size-4 text-success" />
                  {benefit}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}

function StatusCard({ account }: { account: SellerAccount }) {
  const { profile, documents, verification } = account;
  const verified = verification.status === "approved";
  const required = verification.requiredDocuments;
  const relevant = documents.filter((doc) => required.includes(doc.type));
  const approvedCount = relevant.filter((doc) => doc.status === "approved").length;
  const uploadedCount = required.length - verification.missingDocuments.length;
  const count = verification.status === "draft" ? uploadedCount : approvedCount;
  const countLabel = verification.status === "draft" ? "uploaded" : "approved";

  const content: Record<SellerAccount["verification"]["status"], { title: string; text: string; icon: IconName; tone: Tone; hint: string }> = {
    draft: {
      title: "Not verified yet",
      text: profile
        ? verification.coverMissing
          ? "Upload the documents below and add your store cover photo on Company profile, then submit them for review."
          : "Upload the documents below, then submit them for review."
        : "Complete your company profile first, then upload your documents.",
      icon: "file",
      tone: "neutral",
      hint:
        verification.missingDocuments.length > 0
          ? verification.coverMissing
            ? "Upload every document and add the cover photo to submit"
            : "Upload every document to submit"
          : verification.coverMissing
            ? "Add your store cover photo to submit"
            : "Ready to submit for review",
    },
    pending: {
      title: "In review",
      text: "We are checking your documents. You will get an email when the review is done.",
      icon: "clock",
      tone: "warning",
      hint: "Documents are locked during the review",
    },
    approved: {
      title: "Verified seller",
      text: verification.updatePending
        ? "An update you sent is being reviewed. Your store, products and quotations stay live meanwhile."
        : "Buyers see a verified badge on your store and every product.",
      icon: "check-circle",
      tone: "success",
      hint: "Replaced documents are reviewed; you stay verified",
    },
    rejected: {
      title: "Changes needed",
      text: verification.rejectionReason ?? "Some documents were not accepted. Replace them and submit again.",
      icon: "help-circle",
      tone: "danger",
      hint: verification.coverMissing ? "Replace the rejected documents, add your store cover photo, then submit again" : "Replace the rejected documents, then submit again",
    },
  };
  const view = content[verification.status];
  const iconBg: Record<Tone, string> = {
    success: "bg-success/16 text-success",
    warning: "bg-seller-orange/12 text-seller-orange",
    danger: "bg-destructive/12 text-destructive",
    neutral: "bg-surface text-text-body",
    info: "bg-sky-blue/12 text-sky-blue",
    muted: "bg-surface text-text-muted",
  };

  return (
    <section
      aria-label="Verification status"
      className="flex flex-col gap-[18px] rounded-[24px] bg-panel shadow-raised px-5 py-[22px] sm:flex-row sm:items-center sm:px-6"
    >
      {/* Verified (developer request, 6 Dec 2026): the company's own logo and the blue verified mark, as buyers see them; no status icons. */}
      {verified && profile ? (
        // Same as the Company profile logo: fills a rounded square, no frame (developer request, 6 Dec 2026).
        <span className="flex size-[60px] shrink-0 items-center justify-center overflow-hidden rounded-[16px] bg-seller-orange">
          {profile.logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived storage URL
            <img src={profile.logo.url} alt={`${profile.companyName} logo`} className="size-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <span className="text-[20px] leading-[normal] font-semibold text-white">{initials(profile.companyName)}</span>
          )}
        </span>
      ) : (
        <span className={cn("flex size-[60px] shrink-0 items-center justify-center rounded-full", iconBg[view.tone])}>
          <Icon name={view.icon} className="size-7" />
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1 leading-[normal]">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[22px] font-medium text-text-strong">{view.title}</h2>
          {verified ? (
            <VerifiedMark className="size-[22px]" />
          ) : verification.status === "pending" ? null : (
            <StatusChip compact tip="right" tone={VERIFICATION_STATUS[verification.status].tone} icon={VERIFICATION_STATUS[verification.status].icon}>{VERIFICATION_STATUS[verification.status].label}</StatusChip>
          )}
        </div>
        {verified && profile ? (
          <p className="text-[13px] font-medium text-text-muted">{[profile.city, GCC_COUNTRY_NAMES[profile.country]].filter(Boolean).join(", ")}</p>
        ) : null}
        <p className="text-sm break-words text-text-subtle">{view.text}</p>
        {!profile ? (
          <Link href="/seller/company-profile" className={cn("mt-1 w-fit rounded-sm text-sm font-medium text-text-strong underline", focusRing)}>
            Complete company profile
          </Link>
        ) : verification.coverMissing ? (
          // The cover lives with the logo on Company profile (6 Dec 2026); it is still needed to submit.
          <Link href={`/seller/company-profile#${COVER_SECTION_ID}`} className={cn("mt-1 w-fit rounded-sm text-sm font-medium text-text-strong underline", focusRing)}>
            Add your store cover photo
          </Link>
        ) : null}
      </div>
      <div className="flex w-full flex-col gap-2 leading-[normal] sm:w-[260px]">
        <p className="text-[13px] font-medium text-text-body">
          {count} of {required.length} documents {countLabel}
        </p>
        <div
          role="progressbar"
          aria-label={`Documents ${countLabel}`}
          aria-valuemin={0}
          aria-valuemax={required.length}
          aria-valuenow={count}
          className="h-1.5 overflow-hidden rounded-full bg-black/8"
        >
          <div className="h-full rounded-full bg-success" style={{ width: `${(count / Math.max(required.length, 1)) * 100}%` }} />
        </div>
        <p className="text-xs text-text-subtle">{view.hint}</p>
      </div>
    </section>
  );
}

const TYPE_NAME: Record<string, string> = { "application/pdf": "PDF", "image/jpeg": "JPG", "image/png": "PNG" };

/** e.g. "PDF · 240 KB · 12 Nov 2026" */
function fileSummary(doc: SellerDocument): string {
  const size = doc.sizeBytes >= 1024 * 1024 ? `${(doc.sizeBytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(doc.sizeBytes / 1024))} KB`;
  const date = new Date(doc.uploadedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return [TYPE_NAME[doc.contentType] ?? "File", size, date].join(" · ");
}

function DocumentRow({
  type,
  doc,
  update,
  submitted,
  divider,
  canChange,
  onUpload,
}: {
  type: DocumentType;
  doc: SellerDocument | undefined;
  /** Verified sellers: the new file sent for review (or not accepted). */
  update?: SellerDocument;
  submitted: boolean;
  divider: boolean;
  canChange: boolean;
  onUpload: () => void;
}) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string>();
  /** Set when the browser blocked the new tab: the admin opens it with a real link instead (this page is never replaced). */
  const [blockedUrl, setBlockedUrl] = useState<string>();

  const status = !doc
    ? { label: "Required", tone: "warning" as const, icon: FileUp }
    : doc.status === "pending" && !submitted
      ? { label: "Uploaded", tone: "neutral" as const, icon: FileCheck }
      : DOCUMENT_STATUS[doc.status];
  const detail =
    doc?.status === "rejected" && doc.rejectionReason
      ? doc.rejectionReason
      : doc
        ? [doc.documentNumber, fileSummary(doc)].filter(Boolean).join(" · ")
        : MISSING_TEXT[type];

  /** Open the file in a new tab through a 5-minute signed link. */
  async function view() {
    if (!doc) return;
    setError(undefined);
    setBlockedUrl(undefined);
    setOpening(true);
    // Open the tab now (inside the click), so pop-up blockers allow it.
    const tab = window.open("", "_blank");
    try {
      const link = await getDocumentLink(doc.id);
      if (!link.url.startsWith("https://")) throw new Error("Unexpected link");
      if (tab) {
        tab.opener = null;
        tab.location.replace(link.url);
      } else {
        setBlockedUrl(link.url);
      }
    } catch (err) {
      tab?.close();
      setError(err instanceof ApiError ? err.message : "Could not open the document. Please try again.");
    } finally {
      setOpening(false);
    }
  }

  return (
    <li className={cn("flex flex-col gap-1", divider && "border-t border-line")}>
      <div className="flex flex-wrap items-center gap-3.5 py-[13px] sm:flex-nowrap">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-surface text-text-body">
          <Icon name="file" className="size-[18px]" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-[3px] leading-[normal]">
          <p className="text-sm font-medium text-text-strong">{DOCUMENT_LABELS[type]}</p>
          <p className={cn("truncate text-xs", doc?.status === "rejected" ? "text-destructive" : "text-text-subtle")}>{detail}</p>
        </div>
        <StatusChip compact tone={status.tone} icon={status.icon}>{status.label}</StatusChip>
        <div className="flex gap-2">
          {doc ? (
            <button
              type="button"
              onClick={view}
              disabled={opening}
              className={cn(
                "flex h-[34px] items-center justify-center rounded-full border border-black/30 px-4 text-[13px] leading-[normal] font-medium text-text-strong hover:bg-black/4 disabled:opacity-60",
                focusRing,
              )}
            >
              {opening ? "Opening…" : "View"}
            </button>
          ) : null}
          {canChange ? (
            <button
              type="button"
              onClick={onUpload}
              className={cn(
                "flex h-[34px] items-center justify-center rounded-full px-4 text-[13px] leading-[normal] font-medium",
                doc ? "border border-black/30 text-text-strong hover:bg-black/4" : "bg-side-accent text-white hover:opacity-90",
                focusRing,
              )}
            >
              {doc || update ? "Replace" : "Upload"}
            </button>
          ) : null}
        </div>
      </div>
      {update ? (
        <div
          className={cn(
            "mb-3 flex flex-wrap items-center gap-2 rounded-[12px] px-3.5 py-2.5 text-[13px] leading-normal sm:ml-[54px]",
            update.status === "rejected" ? "bg-destructive/8" : "bg-surface",
          )}
        >
          <StatusChip compact tip="right" tone={update.status === "rejected" ? "danger" : "warning"} icon={update.status === "rejected" ? FileWarning : Hourglass}>{update.status === "rejected" ? "Update not accepted" : "Update in review"}</StatusChip>
          <span className={cn("min-w-0 flex-1", update.status === "rejected" ? "text-destructive" : "text-text-body")}>
            {update.status === "rejected"
              ? `${update.rejectionReason ?? "Not accepted."} Your current document stays in use.`
              : `New file sent ${new Date(update.uploadedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}. The current one stays in use until it is approved.${type === "bank_proof" ? " Payouts are paused until then." : ""}`}
          </span>
        </div>
      ) : null}
      {blockedUrl ? (
        <a href={blockedUrl} target="_blank" rel="noopener noreferrer" onClick={() => setBlockedUrl(undefined)} className="w-fit pb-2 text-[13px] font-medium text-text-strong underline">
          Your browser blocked the new tab. Open the document
        </a>
      ) : null}
      {error ? (
        <p role="alert" className="pb-2 text-[13px] leading-[normal] text-destructive">
          {error}
        </p>
      ) : null}
    </li>
  );
}

/** Side card: upload (or replace) the selected document, by drag and drop or the file chooser. */
function UploadPanel({
  type,
  hasProfile,
  replacing,
  asUpdate = false,
  onDone,
}: {
  type: DocumentType;
  hasProfile: boolean;
  replacing: boolean;
  /** Verified seller: the file is sent as an update for review. */
  asUpdate?: boolean;
  onDone?: () => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const numberId = useId();
  const [documentNumber, setDocumentNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();
  const submitDocument = useSubmitDocument();
  const toast = useToast();
  const disabled = !hasProfile || busy;

  async function send(file: File) {
    setDone(undefined);
    const problem = checkFile("seller_document", file);
    if (problem) return setError(problem);
    setError(undefined);
    setBusy(true);
    try {
      const uploadId = await uploadFile("seller", "seller_document", file);
      await submitDocument.mutateAsync({ type, uploadId, documentNumber: documentNumber.trim() || null });
      setDocumentNumber("");
      if (asUpdate) {
        toast.success(`${DOCUMENT_LABELS[type]} sent for review.`, "Your current one stays in use until it is approved.");
        onDone?.();
        return;
      }
      setDone(`${DOCUMENT_LABELS[type]} uploaded.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The upload did not finish. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void send(file);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    const file = event.dataTransfer.files[0];
    if (file) void send(file);
  }

  return (
    <section aria-label={`Upload ${DOCUMENT_LABELS[type]}`} className="flex flex-col gap-3 rounded-[24px] bg-panel shadow-raised px-6 py-[22px]">
      <div className="flex items-start gap-2">
        <h2 className="min-w-0 flex-1 text-lg leading-[normal] font-medium text-text-strong">
          {asUpdate ? "New file: " : replacing ? "Replace " : ""}
          {DOCUMENT_LABELS[type]}
        </h2>
        {asUpdate && onDone ? (
          <button type="button" onClick={onDone} disabled={busy} className={cn("rounded-sm text-[13px] font-medium text-text-muted hover:text-text-strong", focusRing)}>
            Cancel
          </button>
        ) : null}
      </div>
      {asUpdate ? <p className="text-[13px] leading-normal text-text-muted">Sent to Muhrak for review. Your current file stays in use until it is approved.</p> : null}

      {!hasProfile ? (
        <p className="text-sm leading-normal text-text-muted">
          <Link href="/seller/company-profile" className={cn("rounded-sm font-medium text-text-strong underline", focusRing)}>
            Complete your company profile
          </Link>{" "}
          before uploading documents.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <label htmlFor={numberId} className="flex items-center gap-1.5 leading-[normal]">
            <span className="text-sm font-medium text-text-strong">{NUMBER_LABEL[type].label}</span>
            <span className="text-[13px] text-text-subtle">Optional</span>
          </label>
          <input
            id={numberId}
            value={documentNumber}
            maxLength={64}
            placeholder={NUMBER_LABEL[type].placeholder}
            onChange={(event) => setDocumentNumber(event.target.value)}
            disabled={busy}
            className={cn(inputClass, "h-11 text-[15px]")}
          />
        </div>
      )}

      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        aria-disabled={disabled}
        className={cn(
          "flex flex-col items-center gap-2 rounded-[16px] border-[1.5px] border-dashed px-4 py-[22px] text-center leading-[normal]",
          dragging ? "border-side-accent bg-seller-orange/5" : "border-black/22",
          disabled && "opacity-50",
        )}
      >
        <Icon name="upload" className="size-[22px] text-text-strong" />
        <p className="text-sm font-medium text-text-strong">{busy ? "Uploading…" : "Drop the file here"}</p>
        <p className="text-xs text-text-subtle">{describeRules("seller_document")}</p>
        <button
          type="button"
          disabled={disabled}
          onClick={() => fileInput.current?.click()}
          className={cn(
            "flex h-[34px] items-center justify-center rounded-full bg-sidebar-bg px-4 text-[13px] font-medium text-white hover:opacity-90 disabled:cursor-not-allowed",
            focusRing,
          )}
        >
          Browse files
        </button>
        <input ref={fileInput} type="file" accept={acceptFor("seller_document")} className="hidden" onChange={onChange} />
      </div>

      {error ? (
        <p role="alert" className="text-[13px] leading-[normal] text-destructive">
          {error}
        </p>
      ) : done ? (
        <p role="status" className="text-[13px] leading-[normal] text-text-muted">
          {done}
        </p>
      ) : null}
    </section>
  );
}
