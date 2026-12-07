import { describe, expect, it } from "vitest";
import { emailJobSchema, type EmailJob } from "../../schemas";
import { renderEmail } from "./templates";

/** Cash on delivery order emails (Day 13). */
function job(data: Partial<Extract<EmailJob, { template: "order-update" }>["data"]> = {}): EmailJob {
  return emailJobSchema.parse({
    template: "order-update",
    to: "s@example.test",
    data: {
      kind: "placed",
      side: "seller",
      fullName: "Sami",
      orderReference: "OR-1001",
      counterpartName: "Misfar",
      total: "20.500 OMR",
      deliveryDays: 7,
      respondBy: "30 Nov, 21:35 (Oman time)",
      reason: null,
      orderUrl: "https://muhrak.test/seller/orders?id=abc",
      ...data,
    },
  });
}

describe("order-update email", () => {
  it("placed: tells the seller to confirm by the deadline, with the cash total and a link", () => {
    const mail = renderEmail(job());
    expect(mail.subject).toBe("New order OR-1001 from Misfar: please confirm");
    expect(mail.text).toContain("They pay you 20.500 OMR in cash on delivery. Confirm or decline it by 30 Nov, 21:35 (Oman time)");
    expect(mail.html).toContain('href="https://muhrak.test/seller/orders?id=abc"');
  });

  it("each kind has its own subject", () => {
    expect(renderEmail(job({ kind: "confirmed", side: "buyer", counterpartName: "DQC" })).subject).toBe("DQC confirmed your order OR-1001");
    expect(renderEmail(job({ kind: "declined", side: "buyer", counterpartName: "DQC", reason: "Out of stock" })).text).toContain("Reason: Out of stock");
    expect(renderEmail(job({ kind: "cancelled" })).subject).toBe("Misfar cancelled order OR-1001");
    expect(renderEmail(job({ kind: "lapsed", side: "buyer", counterpartName: "DQC" })).subject).toBe("Your order OR-1001 was cancelled");
    expect(renderEmail(job({ kind: "lapsed" })).subject).toContain("not confirmed in time");
  });

  it("escapes names and reasons in the HTML", () => {
    const mail = renderEmail(job({ kind: "declined", side: "buyer", counterpartName: "<b>DQC</b>", reason: "<script>alert(1)</script>" }));
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).not.toContain("<b>DQC</b>");
    expect(mail.html).toContain("&lt;script&gt;");
  });

  it("refuses an unknown kind", () => {
    expect(emailJobSchema.safeParse({ template: "order-update", to: "x@example.test", data: { kind: "paid" } }).success).toBe(false);
  });
});

describe("order-update email: fulfilment (Day 14)", () => {
  it("each step has its own subject", () => {
    expect(renderEmail(job({ kind: "shipped", side: "buyer", counterpartName: "DQC", reason: "Aramex, tracking AX1" })).text).toContain("Shipping: Aramex, tracking AX1");
    expect(renderEmail(job({ kind: "delivered", side: "buyer", counterpartName: "DQC" })).subject).toBe("Order OR-1001 delivered: please confirm");
    expect(renderEmail(job({ kind: "refused", side: "buyer", counterpartName: "DQC", reason: "Not at home" })).subject).toBe("Order OR-1001 was marked as refused");
    expect(renderEmail(job({ kind: "completed" })).subject).toBe("Order OR-1001 is complete");
    expect(renderEmail(job({ kind: "problem", reason: "Wrong part" })).subject).toBe("Misfar reported a problem with order OR-1001");
  });

  it("the admin's problem alert names both sides and links to the console", () => {
    const mail = renderEmail(job({ kind: "problem", side: "admin", counterpartName: "Misfar (buyer) and DQC (seller)", reason: "Wrong part", orderUrl: "https://admin.muhrak.test/admin" }));
    expect(mail.subject).toBe("Problem reported on order OR-1001");
    expect(mail.text).toContain("Order between: Misfar (buyer) and DQC (seller)");
    expect(mail.text).toContain("Problem: Wrong part");
    expect(mail.html).toContain('href="https://admin.muhrak.test/admin"');
  });
});

describe("garage-reply email (30 Nov 2026)", () => {
  const mail = renderEmail(
    emailJobSchema.parse({
      template: "garage-reply",
      to: "b@example.test",
      data: {
        fullName: "Basil",
        postReference: "GP-1001",
        partName: "Swing <motor> seal kit",
        sellerName: "Najd Parts",
        sellerPlace: "Muscat, Oman",
        chatUrl: "https://muhrak.test/buyer/messages?rfq=abc",
      },
    }),
  );

  it("names the seller and the part, and links the chat", () => {
    expect(mail.subject).toBe("Najd Parts has the part you posted: Swing <motor> seal kit");
    expect(mail.text).toContain("Najd Parts (Muscat, Oman) says they have the part you posted in the Garage (GP-1001)");
    expect(mail.html).toContain('href="https://muhrak.test/buyer/messages?rfq=abc"');
  });

  it("escapes what the buyer typed", () => {
    expect(mail.html).toContain("Swing &lt;motor&gt; seal kit");
    expect(mail.html).not.toContain("<motor>");
  });
});

describe("seller-review-requested email", () => {
  const review = (resubmitted: boolean): EmailJob =>
    emailJobSchema.parse({
      template: "seller-review-requested",
      to: "admin@muhrak.test",
      data: { fullName: "Admin", companyName: "<b>Najd</b>", kind: "Parts seller", country: "Oman", resubmitted, reviewUrl: "https://muhrak.test/admin/sellers/1" },
    });

  it("names the company and links to its review page; escapes the name", () => {
    const mail = renderEmail(review(false));
    expect(mail.subject).toBe("New verification request: <b>Najd</b>");
    expect(mail.text).toContain("https://muhrak.test/admin/sellers/1");
    expect(mail.html).toContain("&lt;b&gt;Najd&lt;/b&gt;");
    expect(mail.html).not.toContain("<b>Najd</b>");
  });

  it("says when it was sent again after changes", () => {
    expect(renderEmail(review(true)).subject).toBe("Sent again for verification: <b>Najd</b>");
  });
});
