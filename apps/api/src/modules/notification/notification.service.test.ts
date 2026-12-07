import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/jobs", () => ({ enqueueJob: vi.fn() }));

import { enqueueJob } from "../../shared/jobs";
import { sendOrderUpdateEmail } from "./notification.service";

const ORDER = "11111111-1111-4111-8111-111111111111";
const base = {
  kind: "problem" as const,
  fullName: "Someone",
  orderId: ORDER,
  orderReference: "OR-1001",
  counterpartName: "Buyer (buyer) and Seller (seller)",
  total: "OMR 22.500",
  deliveryDays: 3,
  respondBy: null,
  reason: "Wrong part delivered",
};

const keys = () => vi.mocked(enqueueJob).mock.calls.map(([, , , options]) => options?.dedupeKey);

describe("order update emails: dedupe keys", () => {
  beforeEach(() => vi.mocked(enqueueJob).mockReset());

  it("every admin gets their own copy of a problem report (Day 19: only the first admin was told)", async () => {
    await sendOrderUpdateEmail({ ...base, side: "admin", to: "a1@example.test" });
    await sendOrderUpdateEmail({ ...base, side: "admin", to: "a2@example.test" });
    const [first, second] = keys();
    expect(first).not.toBe(second);
    expect(first).toMatch(new RegExp(`^order-problem-admin-${ORDER}-[0-9a-f]{32}$`));
    // No raw email in the key (the jobs table keeps keys).
    expect(keys().join(" ")).not.toContain("@");
  });

  it("the same admin and order give the same key (a retry does not send twice)", async () => {
    await sendOrderUpdateEmail({ ...base, side: "admin", to: "A1@example.test" });
    await sendOrderUpdateEmail({ ...base, side: "admin", to: "a1@example.test" });
    const [first, second] = keys();
    expect(first).toBe(second);
  });

  it("buyer and seller keys stay one per order and side", async () => {
    await sendOrderUpdateEmail({ ...base, side: "seller", to: "s@example.test" });
    expect(keys()).toEqual([`order-problem-seller-${ORDER}`]);
  });
});
