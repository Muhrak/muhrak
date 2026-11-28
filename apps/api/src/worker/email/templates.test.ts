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
