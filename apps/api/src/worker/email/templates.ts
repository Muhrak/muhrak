import type { EmailJob } from "../../schemas";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Simple, email-client-safe layout in the Muhrak light style: white card, near-black button. */
/**
 * The Muhrak email look (developer request, 8 Dec 2026), from the design the
 * developer drew in Resend: a colour line across the top of the white card,
 * the MUHRAK wordmark with a short underline, and the main button in the
 * side's colour. Buyer emails use the buyer blue, seller emails the seller
 * orange, admin and account emails with no side the neutral Muhrak look
 * (blue into orange, near-black button). Gradients have a plain colour
 * first for mail apps that do not draw them (Outlook).
 */
type EmailTheme = "buyer" | "seller" | "muhrak";

const THEMES: Record<EmailTheme, { line: string; lineFallback: string; accent: string; label: string }> = {
  buyer: { line: "linear-gradient(90deg,#84c9e8,#519ed2,#577fba)", lineFallback: "#519ed2", accent: "#2c6db3", label: "Buyer Centre" },
  seller: { line: "linear-gradient(90deg,#ff8a3d,#ff5a1f)", lineFallback: "#ff5a1f", accent: "#ff5a1f", label: "Seller Centre" },
  muhrak: { line: "linear-gradient(90deg,#519ed2,#577fba 45%,#ff8a3d 70%,#ff5a1f)", lineFallback: "#577fba", accent: "#0a0b12", label: "" },
};

/** Which look an email gets: by its template, or by the side it was sent to (account emails, order updates). */
function emailTheme(job: EmailJob): EmailTheme {
  switch (job.template) {
    case "password-reset":
    case "verify-email":
    case "account-suspended":
    case "account-reinstated":
    case "password-changed":
    case "account-exists":
      return job.data.side === "buyer" || job.data.side === "seller" ? job.data.side : "muhrak";
    case "order-update":
      return job.data.side === "admin" ? "muhrak" : job.data.side;
    case "garage-reply":
    case "garage-removed":
    case "quote-new":
      return "buyer";
    case "seller-verified":
    case "seller-changes-needed":
    case "rfq-new":
    case "seller-update-reviewed":
      return "seller";
    default:
      return "muhrak"; // admin and operations emails
  }
}

/** The main button of an email, in the theme's colour. */
function buttonStyle(theme: EmailTheme): string {
  return `display:inline-block;background:${THEMES[theme].accent};color:#ffffff;text-decoration:none;font-size:15px;font-weight:bold;padding:14px 28px;border-radius:999px;`;
}

function layout(theme: EmailTheme, title: string, bodyHtml: string): string {
  const look = THEMES[theme];
  const label = look.label ? `<span style="font-size:12px;font-weight:bold;letter-spacing:0.5px;color:${look.accent};">${look.label}</span>` : "";
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f5f5f7;font-family:Arial,Helvetica,sans-serif;color:#0a0a0a;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f7;padding:32px 16px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:24px;overflow:hidden;">
          <tr><td style="height:4px;line-height:4px;font-size:0;background:${look.lineFallback};background-image:${look.line};">&nbsp;</td></tr>
          <tr><td style="padding:28px 32px 32px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
              <tr><td style="padding-bottom:24px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
                  <td style="font-size:15px;font-weight:bold;letter-spacing:2.5px;color:#0a0b12;">MUHRAK
                    <div style="width:22px;height:2px;margin-top:6px;background:${look.lineFallback};background-image:${look.line};font-size:0;line-height:0;">&nbsp;</div>
                  </td>
                  <td align="right" style="vertical-align:top;">${label}</td>
                </tr></table>
              </td></tr>
              <tr><td style="font-size:24px;line-height:1.3;padding-bottom:12px;color:#0a0b12;">${escapeHtml(title)}</td></tr>
              ${bodyHtml}
            </table>
          </td></tr>
        </table>
        <p style="font-size:12px;color:#8e8e96;margin-top:16px;">Muhrak · Spare parts across Oman</p>
      </td></tr>
    </table>
  </body>
</html>`;
}

export function renderEmail(job: EmailJob): RenderedEmail {
  const theme = emailTheme(job);
  switch (job.template) {
    case "password-reset": {
      const { fullName, resetUrl, expiresInMinutes } = job.data;
      const url = escapeHtml(resetUrl);
      return {
        subject: "Reset your Muhrak password",
        text: [
          `Hi ${fullName},`,
          "",
          "We received a request to reset the password for your Muhrak account.",
          `Open this link to choose a new password (it works once and expires in ${expiresInMinutes} minutes):`,
          resetUrl,
          "",
          "If you did not ask for this, you can ignore this email. Your password stays the same.",
        ].join("\n"),
        html: layout(
          theme,
          "Reset your password",
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:24px;">
            Hi ${escapeHtml(fullName)}, we received a request to reset the password for your Muhrak account.
            The link works once and expires in ${expiresInMinutes} minutes.
          </td></tr>
          <tr><td style="padding-bottom:24px;">
            <a href="${url}" style="${buttonStyle(theme)}">Choose a new password</a>
          </td></tr>
          <tr><td style="font-size:13px;line-height:1.5;color:#6b6b73;">
            If the button does not work, copy this link into your browser:<br>
            <a href="${url}" style="color:#0a0a0a;word-break:break-all;">${url}</a><br><br>
            If you did not ask for this, ignore this email. Your password stays the same.
          </td></tr>`,
        ),
      };
    }

    case "account-suspended": {
      const { fullName, reason } = job.data;
      return {
        subject: "Your Muhrak account is suspended",
        text: [
          `Hi ${fullName},`,
          "",
          "Your Muhrak account has been suspended. You cannot sign in while it is suspended.",
          "",
          "Reason given by Muhrak:",
          reason,
          "",
          "If you think this is a mistake, reply to this email.",
        ].join("\n"),
        html: layout(
          theme,
          "Your account is suspended",
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:16px;">
            Hi ${escapeHtml(fullName)}, your Muhrak account has been suspended. You cannot sign in while it is suspended.
          </td></tr>
          <tr><td style="padding-bottom:16px;">
            <div style="background:#f5f5f7;border-radius:16px;padding:16px 20px;font-size:14px;line-height:1.5;color:#0a0b12;white-space:pre-line;"><strong>Reason</strong><br>${escapeHtml(reason)}</div>
          </td></tr>
          <tr><td style="font-size:13px;line-height:1.5;color:#6b6b73;">If you think this is a mistake, reply to this email.</td></tr>`,
        ),
      };
    }

    case "account-reinstated": {
      const { fullName, loginUrl } = job.data;
      const url = escapeHtml(loginUrl);
      return {
        subject: "Your Muhrak account is active again",
        text: [`Hi ${fullName},`, "", "Your Muhrak account is active again. You can sign in now:", loginUrl].join("\n"),
        html: layout(
          theme,
          "Your account is active again",
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:24px;">
            Hi ${escapeHtml(fullName)}, your Muhrak account is active again. You can sign in now.
          </td></tr>
          <tr><td style="padding-bottom:8px;">
            <a href="${url}" style="${buttonStyle(theme)}">Log in</a>
          </td></tr>`,
        ),
      };
    }

    case "password-changed": {
      const { fullName, resetUrl } = job.data;
      const url = escapeHtml(resetUrl);
      return {
        subject: "Your Muhrak password was changed",
        text: [
          `Hi ${fullName},`,
          "",
          "The password for your Muhrak account was just changed, and every other device was signed out.",
          "",
          "If this was you, there is nothing to do.",
          `If it was not you, reset your password now: ${resetUrl}`,
        ].join("\n"),
        html: layout(
          theme,
          "Your password was changed",
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:24px;">
            Hi ${escapeHtml(fullName)}, the password for your Muhrak account was just changed, and every other device was signed out.
            If this was you, there is nothing to do.
          </td></tr>
          <tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:24px;">If it was <strong>not</strong> you, reset your password now:</td></tr>
          <tr><td style="padding-bottom:24px;">
            <a href="${url}" style="${buttonStyle(theme)}">Reset my password</a>
          </td></tr>`,
        ),
      };
    }

    case "verify-email": {
      const { fullName, code, expiresInMinutes } = job.data;
      return {
        subject: `${code} is your Muhrak verification code`,
        text: [
          `Hi ${fullName},`,
          "",
          "Welcome to Muhrak. Enter this code to verify your email and activate your account:",
          "",
          code,
          "",
          `It works once and expires in ${expiresInMinutes} minutes. Never share it: Muhrak will never ask you for it.`,
          "",
          "If you did not create a Muhrak account, ignore this email. Nothing will be activated.",
        ].join("\n"),
        html: layout(
          theme,
          "Verify your email",
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:20px;">
            Hi ${escapeHtml(fullName)}, welcome to Muhrak. Enter this code to verify your email and activate your account.
          </td></tr>
          <tr><td style="padding-bottom:20px;">
            <div style="display:inline-block;background:#f5f5f7;border-radius:16px;padding:16px 24px;font-size:32px;font-weight:bold;letter-spacing:10px;color:#0a0b12;font-family:'Courier New',Courier,monospace;">${escapeHtml(code)}</div>
          </td></tr>
          <tr><td style="font-size:13px;line-height:1.5;color:#6b6b73;">
            The code works once and expires in ${expiresInMinutes} minutes. Never share it: Muhrak will never ask you for it.<br><br>
            If you did not create a Muhrak account, ignore this email. Nothing will be activated.
          </td></tr>`,
        ),
      };
    }

    case "account-exists": {
      const { fullName, loginUrl, resetUrl } = job.data;
      return {
        subject: "You already have a Muhrak account",
        text: [
          `Hi ${fullName},`,
          "",
          "Someone tried to sign up for Muhrak with this email, but you already have an account.",
          `Log in: ${loginUrl}`,
          `Forgot your password? Reset it: ${resetUrl}`,
          "",
          "If this was not you, you can ignore this email. Your account has not changed.",
        ].join("\n"),
        html: layout(
          theme,
          "You already have an account",
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:24px;">
            Hi ${escapeHtml(fullName)}, someone tried to sign up for Muhrak with this email, but you already have an account.
          </td></tr>
          <tr><td style="padding-bottom:16px;">
            <a href="${escapeHtml(loginUrl)}" style="${buttonStyle(theme)}">Log in</a>
          </td></tr>
          <tr><td style="font-size:13px;line-height:1.5;color:#6b6b73;">
            Forgot your password? <a href="${escapeHtml(resetUrl)}" style="color:#0a0a0a;">Reset it here</a>.<br><br>
            If this was not you, ignore this email. Your account has not changed.
          </td></tr>`,
        ),
      };
    }

    case "seller-verified": {
      const { fullName, companyName, dashboardUrl } = job.data;
      const url = escapeHtml(dashboardUrl);
      return {
        subject: `${companyName} is now verified on Muhrak`,
        text: [
          `Hi ${fullName},`,
          "",
          `Good news: ${companyName} is now a verified seller on Muhrak.`,
          "Buyers see a verified badge on your store and every product.",
          "",
          `Open your Seller Centre: ${dashboardUrl}`,
        ].join("\n"),
        html: layout(
          theme,
          "Your company is verified",
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:24px;">
            Hi ${escapeHtml(fullName)}, good news: <strong>${escapeHtml(companyName)}</strong> is now a verified seller on Muhrak.
            Buyers see a verified badge on your store and every product.
          </td></tr>
          <tr><td style="padding-bottom:8px;">
            <a href="${url}" style="${buttonStyle(theme)}">Open Seller Centre</a>
          </td></tr>`,
        ),
      };
    }

    case "seller-changes-needed": {
      const { fullName, companyName, reason, documents, verificationUrl } = job.data;
      const url = escapeHtml(verificationUrl);
      const documentLines = documents.map((doc) => `- ${doc.label}: ${doc.reason}`);
      const documentHtml = documents
        .map((doc) => `<li style="margin-bottom:6px;"><strong>${escapeHtml(doc.label)}</strong>: ${escapeHtml(doc.reason)}</li>`)
        .join("");
      return {
        subject: `Changes needed to verify ${companyName}`,
        text: [
          `Hi ${fullName},`,
          "",
          `We reviewed ${companyName} and need a few changes before we can verify it.`,
          ...(reason ? ["", reason] : []),
          ...(documentLines.length > 0 ? ["", "Documents to replace:", ...documentLines] : []),
          "",
          `Fix these and submit again: ${verificationUrl}`,
        ].join("\n"),
        html: layout(
          theme,
          "Changes needed",
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:16px;">
            Hi ${escapeHtml(fullName)}, we reviewed <strong>${escapeHtml(companyName)}</strong> and need a few changes before we can verify it.
          </td></tr>
          ${reason ? `<tr><td style="font-size:15px;line-height:1.5;color:#0a0a0a;padding-bottom:16px;white-space:pre-line;">${escapeHtml(reason)}</td></tr>` : ""}
          ${
            documentHtml
              ? `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:16px;">Documents to replace:<ul style="padding-left:20px;margin:8px 0 0;">${documentHtml}</ul></td></tr>`
              : ""
          }
          <tr><td style="padding-bottom:8px;">
            <a href="${url}" style="${buttonStyle(theme)}">Fix and submit again</a>
          </td></tr>`,
        ),
      };
    }

    case "garage-reply": {
      const { fullName, postReference, partName, sellerName, sellerPlace, chatUrl } = job.data;
      const url = escapeHtml(chatUrl);
      return {
        subject: `${sellerName} has the part you posted: ${partName}`,
        text: [
          `Hi ${fullName},`,
          "",
          `${sellerName} (${sellerPlace}) says they have the part you posted in the Garage (${postReference}): ${partName}.`,
          "",
          `Chat with them and get their quote: ${chatUrl}`,
          "",
          "Never pay before delivery: on Muhrak you pay the seller in cash when the part arrives.",
        ].join("\n"),
        html: layout(
          theme,
          "A seller has your part",
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:16px;">
            Hi ${escapeHtml(fullName)}, <strong>${escapeHtml(sellerName)}</strong> (${escapeHtml(sellerPlace)}) says they have the part you posted in the Garage (${escapeHtml(postReference)}): <strong>${escapeHtml(partName)}</strong>.
          </td></tr>
          <tr><td style="padding-bottom:16px;">
            <a href="${url}" style="${buttonStyle(theme)}">Open the chat</a>
          </td></tr>
          <tr><td style="font-size:13px;line-height:1.5;color:#6b6b73;">Never pay before delivery: on Muhrak you pay the seller in cash when the part arrives.</td></tr>`,
        ),
      };
    }
    case "garage-removed": {
      const { fullName, postReference, partName, reason, garageUrl } = job.data;
      const url = escapeHtml(garageUrl);
      return {
        subject: `Your Garage post ${postReference} was removed`,
        text: [
          `Hi ${fullName},`,
          "",
          `Muhrak removed your Garage post ${postReference} (${partName}). Sellers can no longer see it.`,
          "",
          `Reason: ${reason}`,
          "",
          `If you still need the part, you can post it again following the Garage rules: ${garageUrl}`,
        ].join("\n"),
        html: layout(
          theme,
          "Your Garage post was removed",
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:16px;">
            Hi ${escapeHtml(fullName)}, Muhrak removed your Garage post ${escapeHtml(postReference)} (<strong>${escapeHtml(partName)}</strong>). Sellers can no longer see it.
          </td></tr>
          <tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:16px;"><strong>Reason:</strong> ${escapeHtml(reason)}</td></tr>
          <tr><td style="padding-bottom:16px;">
            <a href="${url}" style="${buttonStyle(theme)}">See your posts</a>
          </td></tr>`,
        ),
      };
    }
    case "rfq-new": {
      const { fullName, reference, buyerName, partName, partNumber, quantity, neededBy, deliverTo, inboxUrl, inquiry } = job.data;
      const url = escapeHtml(inboxUrl);
      // A manufacturer gets an inquiry: answered in Messages, never with a quotation.
      const what = inquiry ? "inquiry" : "quote request";
      const asked = inquiry ? "A buyer sent you an inquiry about your product on Muhrak" : "A buyer asked you for a quote on Muhrak";
      const open = inquiry ? "Open in Messages" : "Open RFQ inbox";
      const rows: [string, string][] = [
        ["Part", partName],
        ...(partNumber ? ([["Part number", partNumber]] as [string, string][]) : []),
        ["Quantity", quantity],
        ["Needed by", neededBy],
        ["Deliver to", deliverTo],
        ["Buyer", buyerName],
      ];
      const rowHtml = rows
        .map(
          ([label, value]) =>
            `<tr><td style="font-size:13px;color:#6b6b73;padding:6px 16px 6px 0;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="font-size:14px;color:#0a0a0a;padding:6px 0;">${escapeHtml(value)}</td></tr>`,
        )
        .join("");
      return {
        subject: `New ${what} ${reference}: ${partName}`,
        text: [
          `Hi ${fullName},`,
          "",
          `${asked} (${reference}).`,
          "",
          ...rows.map(([label, value]) => `${label}: ${value}`),
          "",
          inquiry ? `Reply to the buyer in Messages: ${inboxUrl}` : `Open it in your RFQ inbox: ${inboxUrl}`,
          ...(inquiry ? [] : ["", "Requests close by themselves after 7 days without a reply."]),
        ].join("\n"),
        html: layout(
          theme,
          `New ${what}`,
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:16px;">
            Hi ${escapeHtml(fullName)}, ${inquiry ? "a buyer sent you an inquiry about your product" : "a buyer asked you for a quote"} on Muhrak (${escapeHtml(reference)}).
          </td></tr>
          <tr><td style="padding-bottom:20px;"><table role="presentation" cellpadding="0" cellspacing="0">${rowHtml}</table></td></tr>
          <tr><td style="padding-bottom:16px;">
            <a href="${url}" style="${buttonStyle(theme)}">${open}</a>
          </td></tr>${
            inquiry
              ? ""
              : `
          <tr><td style="font-size:13px;line-height:1.5;color:#6b6b73;">Requests close by themselves after 7 days without a reply.</td></tr>`
          }`,
        ),
      };
    }
    case "order-update": {
      const d = job.data;
      const url = escapeHtml(d.orderUrl);
      const copy = orderUpdateCopy(d);
      const rows: [string, string][] = [
        ["Order", d.orderReference],
        [d.side === "buyer" ? "Seller" : d.side === "seller" ? "Buyer" : "Order between", d.counterpartName],
        ["Total", `${d.total}, cash on delivery`],
        ...(d.reason ? ([[d.kind === "shipped" ? "Shipping" : d.kind === "problem" ? "Problem" : d.kind === "resolved" ? "Decision" : "Reason", d.reason]] as [string, string][]) : []),
      ];
      const rowHtml = rows
        .map(
          ([label, value]) =>
            `<tr><td style="font-size:13px;color:#6b6b73;padding:6px 16px 6px 0;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="font-size:14px;color:#0a0a0a;padding:6px 0;${label === "Total" ? "font-weight:bold;" : ""}">${escapeHtml(value)}</td></tr>`,
        )
        .join("");
      return {
        subject: copy.subject,
        text: [`Hi ${d.fullName},`, "", copy.intro, "", ...rows.map(([label, value]) => `${label}: ${value}`), "", `Open the order: ${d.orderUrl}`].join("\n"),
        html: layout(
          theme,
          copy.title,
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:16px;">
            Hi ${escapeHtml(d.fullName)}, ${escapeHtml(copy.intro)}
          </td></tr>
          <tr><td style="padding-bottom:20px;"><table role="presentation" cellpadding="0" cellspacing="0">${rowHtml}</table></td></tr>
          <tr><td style="padding-bottom:8px;">
            <a href="${url}" style="${buttonStyle(theme)}">Open the order</a>
          </td></tr>`,
        ),
      };
    }

    case "quote-new": {
      const { fullName, quoteReference, rfqReference, sellerName, partName, itemCount, total, deliveryDays, validUntil, revised, requestUrl } = job.data;
      const url = escapeHtml(requestUrl);
      const rows: [string, string][] = [
        ["From", sellerName],
        ["For", itemCount > 1 ? `${partName} and ${itemCount - 1} more item${itemCount > 2 ? "s" : ""}` : partName],
        ["Total", total],
        ["Delivery", `${deliveryDays} day${deliveryDays === 1 ? "" : "s"} after the order is confirmed`],
        ["Valid until", validUntil],
      ];
      const rowHtml = rows
        .map(
          ([label, value]) =>
            `<tr><td style="font-size:13px;color:#6b6b73;padding:6px 16px 6px 0;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="font-size:14px;color:#0a0a0a;padding:6px 0;${label === "Total" ? "font-weight:bold;" : ""}">${escapeHtml(value)}</td></tr>`,
        )
        .join("");
      const intro = revised
        ? `${sellerName} sent you a revised quotation (${quoteReference}) for your request ${rfqReference}. It replaces their earlier one.`
        : `${sellerName} sent you a quotation (${quoteReference}) for your request ${rfqReference}.`;
      return {
        subject: `${revised ? "Revised quotation" : "New quotation"} ${quoteReference} from ${sellerName}`,
        text: [
          `Hi ${fullName},`,
          "",
          intro,
          "",
          ...rows.map(([label, value]) => `${label}: ${value}`),
          "",
          `See the quotation and download the PDF: ${requestUrl}`,
          "",
          "Confirm the order on Muhrak, so it is on record and you can report a problem.",
        ].join("\n"),
        html: layout(
          theme,
          revised ? "Revised quotation" : "New quotation",
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:16px;">
            Hi ${escapeHtml(fullName)}, ${escapeHtml(intro)}
          </td></tr>
          <tr><td style="padding-bottom:20px;"><table role="presentation" cellpadding="0" cellspacing="0">${rowHtml}</table></td></tr>
          <tr><td style="padding-bottom:16px;">
            <a href="${url}" style="${buttonStyle(theme)}">See the quotation</a>
          </td></tr>
          <tr><td style="font-size:13px;line-height:1.5;color:#6b6b73;">Confirm the order on Muhrak, so it is on record and you can report a problem.</td></tr>`,
        ),
      };
    }

    case "ops-alert": {
      const { fullName, period, serverErrors, routes, failedJobs } = job.data;
      const jobsTotal = failedJobs.reduce((sum, item) => sum + item.count, 0);
      const parts = [
        serverErrors > 0 ? `${serverErrors} server error${serverErrors === 1 ? "" : "s"}` : null,
        jobsTotal > 0 ? `${jobsTotal} failed background job${jobsTotal === 1 ? "" : "s"}` : null,
      ].filter(Boolean);
      const lines: string[] = [
        ...(serverErrors > 0 ? [`Server errors: ${serverErrors}`, ...routes.map((item) => `- ${item.route}: ${item.count}`)] : []),
        ...(jobsTotal > 0 ? [`Failed background jobs: ${jobsTotal}`, ...failedJobs.map((item) => `- ${item.queue} / ${item.name}: ${item.count}`)] : []),
      ];
      const listHtml = lines
        .map((line) =>
          line.startsWith("- ")
            ? `<tr><td style="font-size:14px;line-height:1.5;color:#3a3a40;padding:2px 0 2px 12px;font-family:monospace;">${escapeHtml(line.slice(2))}</td></tr>`
            : `<tr><td style="font-size:15px;font-weight:bold;color:#0a0a0a;padding:12px 0 4px;">${escapeHtml(line)}</td></tr>`,
        )
        .join("");
      return {
        subject: `Muhrak alert: ${parts.join(", ")}`,
        text: [
          `Hi ${fullName},`,
          "",
          `Muhrak had ${parts.join(" and ")} between ${period} (Oman time).`,
          "",
          ...lines,
          "",
          "Details are in the API logs on Railway (railway logs --service muhrak). You get at most one of these emails every 15 minutes.",
        ].join("\n"),
        html: layout(
          theme,
          "Muhrak alert",
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:8px;">
            Hi ${escapeHtml(fullName)}, Muhrak had ${escapeHtml(parts.join(" and "))} between ${escapeHtml(period)} (Oman time).
          </td></tr>
          <tr><td><table role="presentation" cellpadding="0" cellspacing="0">${listHtml}</table></td></tr>
          <tr><td style="font-size:13px;line-height:1.5;color:#6b6b73;padding-top:16px;">Details are in the API logs on Railway. You get at most one of these emails every 15 minutes.</td></tr>`,
        ),
      };
    }
    case "seller-review-requested": {
      const { fullName, companyName, kind, country, resubmitted, reviewUrl } = job.data;
      const url = escapeHtml(reviewUrl);
      const intro = resubmitted
        ? `${companyName} (${kind}, ${country}) sent their company for verification again after your notes.`
        : `${companyName} (${kind}, ${country}) sent their company for verification.`;
      return {
        subject: `${resubmitted ? "Sent again for verification" : "New verification request"}: ${companyName}`,
        text: [`Hi ${fullName},`, "", intro, "", `Review the profile and documents: ${reviewUrl}`].join("\n"),
        html: layout(
          theme,
          resubmitted ? "Sent again for verification" : "New verification request",
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:20px;">
            Hi ${escapeHtml(fullName)}, ${escapeHtml(intro)}
          </td></tr>
          <tr><td style="padding-bottom:16px;">
            <a href="${url}" style="${buttonStyle(theme)}">Review the company</a>
          </td></tr>
          <tr><td style="font-size:13px;line-height:1.5;color:#6b6b73;">The documents are in the admin console only.</td></tr>`,
        ),
      };
    }
    case "seller-update-reviewed": {
      const { fullName, companyName, approved, rejected, verificationUrl } = job.data;
      const url = escapeHtml(verificationUrl);
      const someRejected = rejected.length > 0;
      const approvedHtml = approved.length
        ? `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:12px;">Approved: ${escapeHtml(approved.join(", "))}. ${approved.includes("Company details") ? "Your store now shows the new details." : "The new files are now in use."}</td></tr>`
        : "";
      const rejectedHtml = rejected
        .map(
          (item) =>
            `<tr><td style="font-size:14px;line-height:1.5;color:#0a0a0a;padding:4px 0;"><strong>${escapeHtml(item.label)}:</strong> ${escapeHtml(item.reason)}</td></tr>`,
        )
        .join("");
      return {
        subject: someRejected ? `Some updates for ${companyName} were not accepted` : `Your updates for ${companyName} are approved`,
        text: [
          `Hi ${fullName},`,
          "",
          `The Muhrak team reviewed the updates you sent for ${companyName}. Your company stays verified.`,
          "",
          ...(approved.length ? [`Approved: ${approved.join(", ")}.`, ""] : []),
          ...(someRejected
            ? ["Not accepted (your current approved details and documents stay in use):", ...rejected.map((item) => `- ${item.label}: ${item.reason}`), ""]
            : []),
          `Verification page: ${verificationUrl}`,
        ].join("\n"),
        html: layout(
          theme,
          someRejected ? "Some updates were not accepted" : "Your updates are approved",
          `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding-bottom:12px;">
            Hi ${escapeHtml(fullName)}, the Muhrak team reviewed the updates you sent for ${escapeHtml(companyName)}. Your company stays verified.
          </td></tr>
          ${approvedHtml}
          ${someRejected ? `<tr><td style="font-size:15px;line-height:1.5;color:#3a3a40;padding:4px 0 8px;">Not accepted (your current approved details and documents stay in use):</td></tr>${rejectedHtml}` : ""}
          <tr><td style="padding:16px 0 8px;">
            <a href="${url}" style="${buttonStyle(theme)}">Open verification</a>
          </td></tr>`,
        ),
      };
    }
  }
}

type OrderUpdateData = Extract<EmailJob, { template: "order-update" }>["data"];

/** What each order email says (cash on delivery, Day 13). Plain text; escaped by the caller. */
function orderUpdateCopy(d: OrderUpdateData): { subject: string; title: string; intro: string } {
  const days = `${d.deliveryDays} day${d.deliveryDays === 1 ? "" : "s"}`;
  switch (d.kind) {
    case "placed":
      return {
        subject: `New order ${d.orderReference} from ${d.counterpartName}: please confirm`,
        title: "New order to confirm",
        intro: `${d.counterpartName} placed order ${d.orderReference} from your quotation. They pay you ${d.total} in cash on delivery. Confirm or decline it${d.respondBy ? ` by ${d.respondBy}` : ""}; after that it is cancelled. You see the delivery address once you confirm.`,
      };
    case "confirmed":
      return {
        subject: `${d.counterpartName} confirmed your order ${d.orderReference}`,
        title: "Your order is confirmed",
        intro: `${d.counterpartName} confirmed order ${d.orderReference} and will deliver within ${days}. Please have ${d.total} ready in cash for the delivery.`,
      };
    case "declined":
      return {
        subject: `${d.counterpartName} declined your order ${d.orderReference}`,
        title: "Your order was declined",
        intro: `${d.counterpartName} could not take order ${d.orderReference}. You can ask the seller in chat for a new quotation, or request the part from other sellers.`,
      };
    case "cancelled":
      return {
        subject: `${d.counterpartName} cancelled order ${d.orderReference}`,
        title: "Order cancelled by the buyer",
        intro: `${d.counterpartName} cancelled order ${d.orderReference}. Please do not send the parts.`,
      };
    case "lapsed":
      return d.side === "buyer"
        ? {
            subject: `Your order ${d.orderReference} was cancelled`,
            title: "Your order was cancelled",
            intro: `${d.counterpartName} did not confirm order ${d.orderReference} in time, so it was cancelled. You can confirm the quotation again while it is valid.`,
          }
        : {
            subject: `Order ${d.orderReference} was cancelled: not confirmed in time`,
            title: "Order cancelled",
            intro: `Order ${d.orderReference} from ${d.counterpartName} was cancelled because it was not confirmed in time.`,
          };
    case "shipped":
      return {
        subject: `Your order ${d.orderReference} is on its way`,
        title: "Your order is on its way",
        intro: `${d.counterpartName} has shipped order ${d.orderReference}. Please have ${d.total} ready in cash when it arrives.`,
      };
    case "delivered":
      return {
        subject: `Order ${d.orderReference} delivered: please confirm`,
        title: "Did you receive your order?",
        intro: `${d.counterpartName} marked order ${d.orderReference} as delivered and the cash received. Please confirm you received the parts, or report a problem. If you do nothing, the order completes by itself in a few days.`,
      };
    case "refused":
      return {
        subject: `Order ${d.orderReference} was marked as refused`,
        title: "Order marked as refused",
        intro: `${d.counterpartName} says the parts for order ${d.orderReference} were refused at delivery. If that is not right, report it to Muhrak from the order page.`,
      };
    case "completed":
      return {
        subject: `Order ${d.orderReference} is complete`,
        title: "Order complete",
        intro: `Order ${d.orderReference} from ${d.counterpartName} is complete. Thank you for selling on Muhrak.`,
      };
    case "admin_cancelled":
      return {
        subject: `Order ${d.orderReference} was cancelled by Muhrak`,
        title: "Order cancelled by Muhrak",
        intro:
          d.side === "seller"
            ? `Muhrak cancelled order ${d.orderReference} from ${d.counterpartName}. Please do not send the parts. The reason is below.`
            : `Muhrak cancelled your order ${d.orderReference} with ${d.counterpartName}. Do not pay for it. The reason is below.`,
      };
    case "resolved":
      return {
        subject: `Muhrak resolved the problem with order ${d.orderReference}`,
        title: "Problem resolved",
        intro: `Muhrak looked into the problem reported on order ${d.orderReference} with ${d.counterpartName}. What was decided is below.`,
      };
    case "problem":
      return d.side === "admin"
        ? {
            subject: `Problem reported on order ${d.orderReference}`,
            title: "A buyer reported a problem",
            intro: `A problem was reported on order ${d.orderReference} between ${d.counterpartName}. The order will not complete by itself until it is resolved.`,
          }
        : {
            subject: `${d.counterpartName} reported a problem with order ${d.orderReference}`,
            title: "The buyer reported a problem",
            intro: `${d.counterpartName} reported a problem with order ${d.orderReference}. Muhrak will follow up; you can also reply to the buyer in chat.`,
          };
  }
}
