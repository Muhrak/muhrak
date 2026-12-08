import { EMAIL_QUEUE, emailJobSchema, type EmailJob, type EmailSide } from "../../schemas";

type OrderEmailData = Extract<EmailJob, { template: "order-update" }>["data"];

/** Buyers and sellers open the order in their centre; admins open the console (its own host when set). */
function orderUrlFor(side: OrderEmailData["side"], orderId: string): string {
  if (side === "admin") return `${env.ADMIN_WEB_ORIGIN ?? env.WEB_APP_URL}/admin`;
  return `${env.WEB_APP_URL}/${side}/orders?id=${encodeURIComponent(orderId)}`;
}
import { env } from "../../config/env";
import { enqueueJob, type JobExecutor } from "../../shared/jobs";
import { subjectHash } from "../../shared/rate-limit";

/**
 * Notification module: decides WHAT to send and puts it on the queue.
 * The background worker (src/worker) renders the template and calls the
 * email provider, so a slow or failing provider never slows down a request.
 */

/**
 * Queue one email. `dedupeKey` is the job's unique key: adding the same key twice
 * is ignored, so a retried request cannot send the email twice.
 */
async function enqueueEmail(job: EmailJob, dedupeKey: string, tx?: JobExecutor): Promise<void> {
  const payload = emailJobSchema.parse(job);
  await enqueueJob(EMAIL_QUEUE, payload.template, payload, { dedupeKey, tx });
}

export async function sendPasswordResetEmail(input: {
  to: string;
  fullName: string;
  resetUrl: string;
  expiresInMinutes: number;
  /** Unique per reset request, e.g. the reset token's database id. */
  dedupeKey: string;
  side?: EmailSide;
}): Promise<void> {
  await enqueueEmail(
    {
      template: "password-reset",
      to: input.to,
      data: { side: input.side, fullName: input.fullName, resetUrl: input.resetUrl, expiresInMinutes: input.expiresInMinutes },
    },
    `password-reset-${input.dedupeKey}`,
  );
}

/** "Your account was suspended", with the admin's reason. `dedupeKey`: unique per suspension. */
export async function sendAccountSuspendedEmail(input: { to: string; fullName: string; reason: string; dedupeKey: string; side?: EmailSide }, tx?: JobExecutor): Promise<void> {
  await enqueueEmail({ template: "account-suspended", to: input.to, data: { side: input.side, fullName: input.fullName, reason: input.reason } }, `account-suspended-${input.dedupeKey}`, tx);
}

/** "Your account is active again". `dedupeKey`: unique per reinstatement. */
export async function sendAccountReinstatedEmail(input: { to: string; fullName: string; loginUrl: string; dedupeKey: string; side?: EmailSide }, tx?: JobExecutor): Promise<void> {
  await enqueueEmail({ template: "account-reinstated", to: input.to, data: { side: input.side, fullName: input.fullName, loginUrl: input.loginUrl } }, `account-reinstated-${input.dedupeKey}`, tx);
}

/** "Your password was changed" (account settings). `dedupeKey`: unique per change. */
export async function sendPasswordChangedEmail(input: { to: string; fullName: string; resetUrl: string; dedupeKey: string; side?: EmailSide }): Promise<void> {
  await enqueueEmail(
    { template: "password-changed", to: input.to, data: { side: input.side, fullName: input.fullName, resetUrl: input.resetUrl } },
    `password-changed-${input.dedupeKey}`,
  );
}

/** The 6-digit code that activates a new account. `dedupeKey`: unique per code. */
export async function sendVerifyEmail(input: {
  to: string;
  fullName: string;
  code: string;
  expiresInMinutes: number;
  dedupeKey: string;
  side?: EmailSide;
}): Promise<void> {
  await enqueueEmail(
    {
      template: "verify-email",
      to: input.to,
      data: { side: input.side, fullName: input.fullName, code: input.code, expiresInMinutes: input.expiresInMinutes },
    },
    `verify-email-${input.dedupeKey}`,
  );
}

/**
 * Someone signed up with this address, which already has an account. The
 * owner is told how to get in; the account itself is not changed.
 * `dedupeKey`: unique per attempt.
 */
export async function sendAccountExistsEmail(input: {
  to: string;
  fullName: string;
  loginUrl: string;
  resetUrl: string;
  dedupeKey: string;
  side?: EmailSide;
}): Promise<void> {
  await enqueueEmail(
    {
      template: "account-exists",
      to: input.to,
      data: { side: input.side, fullName: input.fullName, loginUrl: input.loginUrl, resetUrl: input.resetUrl },
    },
    `account-exists-${input.dedupeKey}`,
  );
}

/** Tell a seller their company was verified. `dedupeKey`: unique per decision. */
export async function sendSellerVerifiedEmail(input: {
  to: string;
  fullName: string;
  companyName: string;
  dedupeKey: string;
}): Promise<void> {
  await enqueueEmail(
    {
      template: "seller-verified",
      to: input.to,
      data: {
        fullName: input.fullName,
        companyName: input.companyName,
        dashboardUrl: `${env.WEB_APP_URL}/seller/verification`,
      },
    },
    `seller-verified-${input.dedupeKey}`,
  );
}

/** Tell a seller what to fix before they can be verified. `dedupeKey`: unique per decision. */
export async function sendSellerChangesNeededEmail(input: {
  to: string;
  fullName: string;
  companyName: string;
  reason: string | null;
  documents: { label: string; reason: string }[];
  dedupeKey: string;
}): Promise<void> {
  await enqueueEmail(
    {
      template: "seller-changes-needed",
      to: input.to,
      data: {
        fullName: input.fullName,
        companyName: input.companyName,
        reason: input.reason,
        documents: input.documents,
        verificationUrl: `${env.WEB_APP_URL}/seller/verification`,
      },
    },
    `seller-changes-needed-${input.dedupeKey}`,
  );
}

/**
 * Tell a seller about a new quote request. Pass the transaction that saves
 * the request, so the email exists only if the request does.
 * `dedupeKey`: the request id.
 */
export async function sendNewRfqEmail(
  input: {
    to: string;
    fullName: string;
    reference: string;
    buyerName: string;
    partName: string;
    partNumber: string | null;
    quantity: string;
    neededBy: string;
    deliverTo: string;
    rfqId: string;
    /** To a manufacturer: an inquiry, linked to the conversation in Messages (6 Dec 2026). */
    inquiry?: boolean;
  },
  tx?: JobExecutor,
): Promise<void> {
  const { to, rfqId, inquiry = false, ...data } = input;
  const id = encodeURIComponent(rfqId);
  await enqueueEmail(
    {
      template: "rfq-new",
      to,
      data: { ...data, inquiry, inboxUrl: inquiry ? `${env.WEB_APP_URL}/seller/messages?rfq=${id}` : `${env.WEB_APP_URL}/seller/rfq-inbox?id=${id}` },
    },
    `rfq-new-${rfqId}`,
    tx,
  );
}

/**
 * Garage (30 Nov 2026): tell a buyer a seller has the part they posted. Pass
 * the transaction that saves the reply. `dedupeKey`: the request id.
 */
export async function sendGarageReplyEmail(
  input: { to: string; fullName: string; postReference: string; partName: string; sellerName: string; sellerPlace: string; rfqId: string },
  tx?: JobExecutor,
): Promise<void> {
  const { to, rfqId, ...data } = input;
  await enqueueEmail(
    { template: "garage-reply", to, data: { ...data, chatUrl: `${env.WEB_APP_URL}/buyer/messages?rfq=${encodeURIComponent(rfqId)}` } },
    `garage-reply-${rfqId}`,
    tx,
  );
}

/**
 * Garage (2 Dec 2026): an admin removed the buyer's post. Pass the
 * transaction that removes it. One email per post.
 */
export async function sendGarageRemovedEmail(
  input: { to: string; fullName: string; postReference: string; partName: string; reason: string; postId: string },
  tx?: JobExecutor,
): Promise<void> {
  const { to, postId, ...data } = input;
  await enqueueEmail({ template: "garage-removed", to, data: { ...data, garageUrl: `${env.WEB_APP_URL}/garage?tab=mine` } }, `garage-removed-${postId}`, tx);
}

/**
 * Tell a buyer about a new quotation (Day 11). Pass the transaction that
 * saves the quotation, so the email exists only if the quotation does.
 * `dedupeKey`: the quotation id.
 */
export async function sendNewQuoteEmail(
  input: {
    to: string;
    fullName: string;
    quoteId: string;
    quoteReference: string;
    rfqId: string;
    rfqReference: string;
    sellerName: string;
    partName: string;
    itemCount: number;
    total: string;
    deliveryDays: number;
    validUntil: string;
    revised: boolean;
  },
  tx?: JobExecutor,
): Promise<void> {
  const { to, quoteId, rfqId, ...data } = input;
  await enqueueEmail(
    {
      template: "quote-new",
      to,
      data: { ...data, requestUrl: `${env.WEB_APP_URL}/buyer/requests?id=${encodeURIComponent(rfqId)}` },
    },
    `quote-new-${quoteId}`,
    tx,
  );
}

/**
 * Cash on delivery order news (Day 13): see the "order-update" email job.
 * Pass the transaction that changes the order, so the email exists only if
 * the change does. One email per order, kind and reader (dedupe key).
 */
export async function sendOrderUpdateEmail(
  input: {
    to: string;
    side: OrderEmailData["side"];
    kind: OrderEmailData["kind"];
    fullName: string;
    orderId: string;
    orderReference: string;
    counterpartName: string;
    total: string;
    deliveryDays: number;
    respondBy: string | null;
    reason: string | null;
  },
  tx?: JobExecutor,
): Promise<void> {
  const { to, orderId, ...data } = input;
  await enqueueEmail(
    { template: "order-update", to, data: { ...data, orderUrl: orderUrlFor(input.side, orderId) } },
    // Admin copies go to every admin: one key per recipient (hashed, so the
    // jobs table holds no raw email), else only the first admin is told.
    `order-${input.kind}-${input.side}-${orderId}${input.side === "admin" ? `-${subjectHash(to)}` : ""}`,
    tx,
  );
}

/**
 * Tell a verified seller what Muhrak decided on their updates (replaced
 * documents, new company details). `dedupeKey`: unique per decision.
 */
export async function sendSellerUpdateReviewedEmail(input: {
  to: string;
  fullName: string;
  companyName: string;
  approved: string[];
  rejected: { label: string; reason: string }[];
  dedupeKey: string;
}): Promise<void> {
  await enqueueEmail(
    {
      template: "seller-update-reviewed",
      to: input.to,
      data: {
        fullName: input.fullName,
        companyName: input.companyName,
        approved: input.approved,
        rejected: input.rejected,
        verificationUrl: `${env.WEB_APP_URL}/seller/verification`,
      },
    },
    `seller-update-reviewed-${input.dedupeKey}`,
  );
}

/**
 * A company was sent for verification: one email to each admin (developer request, 7 Dec 2026). Pass the
 * transaction that marks the profile "pending", so the email exists only if the submission does.
 * `submissionKey`: the seller and the submission time; the recipient is added (hashed, so the jobs table
 * holds no raw email), so every admin gets one and a retry sends none twice.
 */
export async function sendSellerReviewRequestedEmail(
  input: { to: string; fullName: string; sellerUserId: string; companyName: string; kind: string; country: string; resubmitted: boolean; submissionKey: string },
  tx?: JobExecutor,
): Promise<void> {
  const { to, sellerUserId, submissionKey, ...data } = input;
  await enqueueEmail(
    {
      template: "seller-review-requested",
      to,
      data: { ...data, reviewUrl: `${env.ADMIN_WEB_ORIGIN ?? env.WEB_APP_URL}/admin/sellers/${encodeURIComponent(sellerUserId)}` },
    },
    `seller-review-requested-${submissionKey}-${subjectHash(to)}`,
    tx,
  );
}

/**
 * Error alert to one admin (Day 18). `dedupeKey`: the period and the admin,
 * so one alert per admin per period even if the check runs twice.
 */
export async function sendOpsAlertEmail(input: {
  to: string;
  fullName: string;
  period: string;
  serverErrors: number;
  routes: { route: string; count: number }[];
  failedJobs: { queue: string; name: string; count: number }[];
  dedupeKey: string;
}): Promise<void> {
  const { to, dedupeKey, ...data } = input;
  await enqueueEmail({ template: "ops-alert", to, data }, dedupeKey);
}
