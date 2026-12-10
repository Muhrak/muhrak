import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderRow } from "../../db/schema";
import { orderCreateSchema, type OrderCreateInput } from "../../schemas";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
    PLATFORM_FEE_BP: "500",
  });
});

const TX = { tx: true };
vi.mock("./order.repository", () => ({
  inTransaction: vi.fn(async (work: (tx: unknown) => unknown) => work(TX)),
  findOrder: vi.fn(),
  findByKey: vi.fn(),
  findLiveForQuotation: vi.fn(),
  insertOrder: vi.fn(),
  insertEvent: vi.fn(),
  markPaid: vi.fn(),
  lockOrder: vi.fn(),
  confirm: vi.fn(),
  cancel: vi.fn(),
  cancelDue: vi.fn(),
  cancelUnanswered: vi.fn(),
  advance: vi.fn(),
  markProblem: vi.fn(),
  completeDue: vi.fn(),
  listFor: vi.fn(),
  latestForBuyer: vi.fn(),
  findMany: vi.fn(),
}));
vi.mock("../auth", () => ({ getUsersByIds: vi.fn(), getAddressForOrder: vi.fn(), isUserSuspended: vi.fn(async () => false), getAdminContacts: vi.fn(async () => [{ email: "admin@example.test", fullName: "Muhrak Admin" }]) }));
vi.mock("../quotation", () => ({
  getQuoteForOrder: vi.fn(),
  getQuoteReferences: vi.fn(async () => new Map([["55555555-5555-4555-8555-555555555555", "QT-1001"]])),
  acceptQuoteForOrder: vi.fn(),
  releaseQuoteForOrder: vi.fn(),
  withdrawQuoteForOrder: vi.fn(),
}));
vi.mock("../rfq", () => ({ lockRfqForOrder: vi.fn() }));
vi.mock("../notification", () => ({ sendOrderUpdateEmail: vi.fn() }));

const repo = await import("./order.repository");
const { getAddressForOrder, getUsersByIds, isUserSuspended } = await import("../auth");
const { getQuoteForOrder, acceptQuoteForOrder, releaseQuoteForOrder, withdrawQuoteForOrder } = await import("../quotation");
const { lockRfqForOrder } = await import("../rfq");
const { sendOrderUpdateEmail } = await import("../notification");
const service = await import("./order.service");

const BUYER = "11111111-1111-4111-8111-111111111111";
const OTHER_BUYER = "22222222-2222-4222-8222-222222222222";
const SELLER = "33333333-3333-4333-8333-333333333333";
const OTHER_SELLER = "44444444-4444-4444-8444-444444444444";
const QUOTE = "55555555-5555-4555-8555-555555555555";
const OTHER_QUOTE = "66666666-6666-4666-8666-666666666666";
const RFQ = "77777777-7777-4777-8777-777777777777";
const KEY = "88888888-8888-4888-8888-888888888888";
const ORDER = "99999999-9999-4999-8999-999999999999";
const ADDRESS = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SAVED = { recipientName: "Misfar", phone: "+968 9123 4567", addressLine: "Building 12, Way 3021, Al Khoud, As Seeb, Muscat", notes: null };
const now = new Date("2026-11-22T08:00:00.000Z");

function quote(overrides: Record<string, unknown> = {}) {
  return {
    id: QUOTE,
    reference: "QT-1001",
    rfqId: RFQ,
    buyerUserId: BUYER,
    sellerUserId: SELLER,
    status: "active",
    currency: "OMR",
    subtotalAmount: 18500,
    shippingAmount: 2000,
    vatRateBp: 0,
    vatAmount: 0,
    totalAmount: 20500,
    deliveryDays: 7,
    validUntil: new Date(now.getTime() + 86_400_000),
    sellerCompanyName: "DQC",
    deliveryCity: "Muscat",
    deliveryCountry: "OM",
    ...overrides,
  };
}

function input(overrides: Partial<OrderCreateInput> = {}): OrderCreateInput {
  return {
    quotationId: QUOTE,
    orderKey: KEY,
    addressId: ADDRESS,
    paymentMethod: "cash_on_delivery",
    ...overrides,
  };
}

/** A cash on delivery order just placed (Day 13). */
function cashRow(overrides: Partial<OrderRow> = {}): OrderRow {
  return orderRow({ status: "placed", paymentMethod: "cash_on_delivery", paymentDueAt: null, sellerRespondBy: new Date(now.getTime() + 48 * 3_600_000), ...overrides });
}

function orderRow(overrides: Partial<OrderRow> = {}): OrderRow {
  return {
    id: ORDER,
    number: 1001,
    buyerUserId: BUYER,
    sellerUserId: SELLER,
    rfqId: RFQ,
    quotationId: QUOTE,
    orderKey: KEY,
    status: "awaiting_payment",
    paymentMethod: "online",
    currency: "OMR",
    subtotalAmount: 18500,
    shippingAmount: 2000,
    vatRateBp: 0,
    vatAmount: 0,
    totalAmount: 20500,
    platformFeeBp: 500,
    platformFeeAmount: 925,
    sellerAmount: 19575,
    deliveryDays: 7,
    sellerCompanyName: "DQC",
    buyerName: "Misfar",
    recipientName: "Misfar",
    recipientPhone: "+968 9123 4567",
    addressLine: "Way 3021, Building 12, Al Khoud",
    deliveryNotes: null,
    deliveryCity: "Muscat",
    deliveryCountry: "OM",
    paymentDueAt: new Date(now.getTime() + 24 * 3_600_000),
    paidAt: null,
    sellerRespondBy: null,
    confirmedAt: null,
    packedAt: null,
    shippedAt: null,
    courier: null,
    trackingNumber: null,
    deliveredAt: null,
    completeAfter: null,
    completedAt: null,
    completedBy: null,
    refusedAt: null,
    refuseReason: null,
    problemReportedAt: null,
    problemNote: null,
    problemResolvedAt: null,
    problemResolvedBy: null,
    problemResolution: null,
    cancelledAt: null,
    cancelledBy: null,
    cancelReason: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(repo.findByKey).mockResolvedValue(undefined);
  vi.mocked(getQuoteForOrder).mockResolvedValue(quote() as never);
  const people = [
    { id: BUYER, role: "buyer", fullName: "Misfar", email: "b@example.test" },
    { id: SELLER, role: "seller", fullName: "Sami", email: "s@example.test" },
  ];
  vi.mocked(getUsersByIds).mockImplementation(async (ids: string[]) => people.filter((person) => ids.includes(person.id)) as never);
  vi.mocked(lockRfqForOrder).mockResolvedValue("quoted");
  vi.mocked(acceptQuoteForOrder).mockResolvedValue(true);
  vi.mocked(getAddressForOrder).mockImplementation(async (userId, id) => (userId === BUYER && id === ADDRESS ? { status: "ok" as const, delivery: SAVED } : null));
  vi.mocked(repo.insertOrder).mockImplementation(async (_tx, values) =>
    orderRow({ status: values.status, paymentMethod: values.paymentMethod, paymentDueAt: values.paymentDueAt ?? null, sellerRespondBy: values.sellerRespondBy ?? null, platformFeeAmount: values.platformFeeAmount, sellerAmount: values.sellerAmount }),
  );
});

// ---------------------------------------------------------------- fee

describe("computePlatformFee", () => {
  it("is the rate of the items subtotal, rounded half up to the baisa", () => {
    expect(service.computePlatformFee(18500, 500)).toBe(925);
    expect(service.computePlatformFee(10, 500)).toBe(1); // 0.5 -> 1
    expect(service.computePlatformFee(9, 500)).toBe(0); // 0.45 -> 0
    expect(service.computePlatformFee(9_999_999_999, 3000)).toBe(3_000_000_000); // no float error at the cap
    expect(service.computePlatformFee(18500, 0)).toBe(0);
  });

  it("refuses a bad subtotal or rate", () => {
    expect(() => service.computePlatformFee(0, 500)).toThrow();
    expect(() => service.computePlatformFee(1.5, 500)).toThrow();
    expect(() => service.computePlatformFee(100, 3001)).toThrow();
  });
});

describe("orderCreateSchema", () => {
  it("drops any amount sent by the client: the server copies the quotation's", () => {
    const parsed = orderCreateSchema.parse({ ...input(), total: { amountMinor: 1, currency: "OMR" }, totalAmount: 1, sellerUserId: OTHER_SELLER });
    expect(parsed).not.toHaveProperty("total");
    expect(parsed).not.toHaveProperty("totalAmount");
    expect(parsed).not.toHaveProperty("sellerUserId");
  });

  it("needs a saved address id; address text sent by the client is dropped", () => {
    expect(orderCreateSchema.safeParse({ ...input(), addressId: "not-a-uuid" }).success).toBe(false);
    const { addressId: _drop, ...withoutAddress } = input();
    expect(orderCreateSchema.safeParse(withoutAddress).success).toBe(false);
    const parsed = orderCreateSchema.parse({ ...input(), delivery: { addressLine: "Somewhere else" } });
    expect(parsed).not.toHaveProperty("delivery");
  });
});

// ---------------------------------------------------------------- create

describe("createOrder", () => {
  it("10 Dec 2026: the order copies the buyer's own saved address, looked up by the server", async () => {
    await service.createOrder(BUYER, input(), now);
    expect(getAddressForOrder).toHaveBeenCalledWith(BUYER, ADDRESS);
    expect(repo.insertOrder).toHaveBeenCalledWith(
      TX,
      expect.objectContaining({ recipientName: "Misfar", recipientPhone: "+968 9123 4567", addressLine: SAVED.addressLine, deliveryNotes: null }),
    );
  });

  it("10 Dec 2026: an address whose mobile is not verified is refused (400, nothing written)", async () => {
    vi.mocked(getAddressForOrder).mockResolvedValueOnce({ status: "phone_not_verified" });
    await expect(service.createOrder(BUYER, input(), now)).rejects.toMatchObject({ status: 400 });
    expect(acceptQuoteForOrder).not.toHaveBeenCalled();
    expect(repo.insertOrder).not.toHaveBeenCalled();
  });

  it("10 Dec 2026: an address id that is not this buyer's is refused (400, nothing written)", async () => {
    await expect(service.createOrder(BUYER, input({ addressId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }), now)).rejects.toMatchObject({ status: 400 });
    expect(acceptQuoteForOrder).not.toHaveBeenCalled();
    expect(repo.insertOrder).not.toHaveBeenCalled();
  });

  it("Day 17: a suspended seller's quotation cannot be ordered (409, nothing written)", async () => {
    vi.mocked(isUserSuspended).mockImplementation(async (id) => id === SELLER);
    await expect(service.createOrder(BUYER, input(), now)).rejects.toMatchObject({ status: 409 });
    expect(repo.insertOrder).not.toHaveBeenCalled();
    expect(acceptQuoteForOrder).not.toHaveBeenCalled();
    vi.mocked(isUserSuspended).mockResolvedValue(false);
  });

  it("copies the quotation's amounts (no commission on a cash order), locks the request, accepts the quote and logs the event in ONE transaction", async () => {
    const { order, created } = await service.createOrder(BUYER, input(), now);
    expect(created).toBe(true);
    expect(lockRfqForOrder).toHaveBeenCalledWith(TX, { rfqId: RFQ, buyerUserId: BUYER });
    expect(acceptQuoteForOrder).toHaveBeenCalledWith(TX, { quotationId: QUOTE, buyerUserId: BUYER, at: now });
    const values = vi.mocked(repo.insertOrder).mock.calls[0]![1];
    expect(values).toMatchObject({
      buyerUserId: BUYER,
      sellerUserId: SELLER,
      totalAmount: 20500,
      subtotalAmount: 18500,
      platformFeeBp: 0,
      platformFeeAmount: 0,
      sellerAmount: 20500,
      deliveryCity: "Muscat",
      deliveryCountry: "OM",
      status: "placed",
      paymentMethod: "cash_on_delivery",
      paymentDueAt: null,
      sellerRespondBy: new Date(now.getTime() + 48 * 3_600_000),
    });
    expect(repo.insertEvent).toHaveBeenCalledWith(TX, expect.objectContaining({ from: null, to: "placed", actor: "buyer", actorUserId: BUYER }));
    expect(order.status).toBe("placed");
    expect(order.paymentMethod).toBe("cash_on_delivery");
    expect(order.sellerRespondBy).toBe(new Date(now.getTime() + 48 * 3_600_000).toISOString());
    // The buyer never sees Muhrak's fee or the seller's share.
    expect(order.total.amountMinor).toBe(20500);
    expect(order.platformFee).toBeNull();
    expect(order.sellerAmount).toBeNull();
  });

  it("cash on delivery is the default when the client sends no method", () => {
    const { paymentMethod: _omit, ...rest } = input();
    expect(orderCreateSchema.parse(rest).paymentMethod).toBe("cash_on_delivery");
    expect(orderCreateSchema.safeParse({ ...rest, paymentMethod: "card" }).success).toBe(false);
  });

  it("online payment is refused while no gateway is switched on (phase 2), and nothing is written", async () => {
    await expect(service.createOrder(BUYER, input({ paymentMethod: "online" }), now)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/cash on delivery/) });
    expect(repo.inTransaction).not.toHaveBeenCalled();
    expect(repo.insertOrder).not.toHaveBeenCalled();
  });

  it("another buyer's quotation is not found, and nothing is written", async () => {
    await expect(service.createOrder(OTHER_BUYER, input(), now)).rejects.toMatchObject({ status: 404 });
    expect(repo.inTransaction).not.toHaveBeenCalled();
    expect(repo.insertOrder).not.toHaveBeenCalled();
  });

  it("a seller account id cannot order (not the quotation's buyer)", async () => {
    await expect(service.createOrder(SELLER, input(), now)).rejects.toMatchObject({ status: 404 });
  });

  it.each([
    ["expired", /expired/],
    ["withdrawn", /withdrew/],
    ["superseded", /newer quotation/],
  ])("a %s quotation cannot be ordered", async (status, message) => {
    vi.mocked(getQuoteForOrder).mockResolvedValue(quote({ status }) as never);
    await expect(service.createOrder(BUYER, input(), now)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(message) });
    expect(repo.insertOrder).not.toHaveBeenCalled();
  });

  it("Day 17: a double click whose twin just accepted the quotation gets that order back, not an error", async () => {
    vi.mocked(getQuoteForOrder).mockResolvedValue(quote({ status: "accepted" }) as never);
    vi.mocked(repo.findByKey).mockResolvedValueOnce(undefined).mockResolvedValueOnce(orderRow());
    const { order, created } = await service.createOrder(BUYER, input(), now);
    expect(created).toBe(false);
    expect(order.id).toBe(orderRow().id);
    expect(repo.insertOrder).not.toHaveBeenCalled();
  });

  it("an already accepted quotation points to its existing order (no second order)", async () => {
    vi.mocked(getQuoteForOrder).mockResolvedValue(quote({ status: "accepted" }) as never);
    vi.mocked(repo.findLiveForQuotation).mockResolvedValue(orderRow());
    await expect(service.createOrder(BUYER, input({ orderKey: "12121212-1212-4212-8212-121212121212" }), now)).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/OR-1001/),
    });
    expect(repo.insertOrder).not.toHaveBeenCalled();
  });

  it("the quotation changed after it was read (revised, withdrawn or expired under the lock): conflict, nothing written", async () => {
    vi.mocked(acceptQuoteForOrder).mockResolvedValue(false);
    vi.mocked(getQuoteForOrder).mockResolvedValueOnce(quote() as never).mockResolvedValueOnce(quote({ status: "superseded" }) as never);
    await expect(service.createOrder(BUYER, input(), now)).rejects.toMatchObject({ status: 409 });
    expect(repo.insertOrder).not.toHaveBeenCalled();
    expect(repo.insertEvent).not.toHaveBeenCalled();
  });

  it("a closed request (cancelled or expired) cannot be ordered", async () => {
    vi.mocked(lockRfqForOrder).mockResolvedValue("cancelled");
    await expect(service.createOrder(BUYER, input(), now)).rejects.toMatchObject({ status: 409 });
    expect(acceptQuoteForOrder).not.toHaveBeenCalled();
    expect(repo.insertOrder).not.toHaveBeenCalled();
  });

  it("a double submit (same form key) returns the first order: no second order or event", async () => {
    vi.mocked(repo.findByKey).mockResolvedValue(orderRow());
    const { created } = await service.createOrder(BUYER, input(), now);
    expect(created).toBe(false);
    expect(repo.inTransaction).not.toHaveBeenCalled();
    expect(repo.insertOrder).not.toHaveBeenCalled();
  });

  it("two simultaneous submits: the second finds the first after the lock and writes nothing", async () => {
    vi.mocked(repo.findByKey).mockResolvedValueOnce(undefined).mockResolvedValueOnce(orderRow());
    const { created } = await service.createOrder(BUYER, input(), now);
    expect(created).toBe(false);
    expect(acceptQuoteForOrder).not.toHaveBeenCalled();
    expect(repo.insertOrder).not.toHaveBeenCalled();
  });

  it("a form key reused for another quotation is refused", async () => {
    vi.mocked(repo.findByKey).mockResolvedValue(orderRow({ quotationId: OTHER_QUOTE }));
    await expect(service.createOrder(BUYER, input(), now)).rejects.toMatchObject({ status: 400 });
  });
});

// ---------------------------------------------------------------- buyer cancels

describe("cancelOrder", () => {
  it.each(["placed", "confirmed", "packed"] as const)("the buyer cancels a %s cash order: quotation valid again, event logged, in one transaction", async (status) => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status, confirmedAt: status === "placed" ? null : now }));
    vi.mocked(repo.cancel).mockResolvedValue(cashRow({ status: "cancelled", cancelledAt: now, cancelledBy: "buyer", cancelReason: service.CANCEL_REASONS.buyer }));
    const order = await service.cancelOrder(BUYER, ORDER, now);
    expect(order.status).toBe("cancelled");
    expect(order.cancelledBy).toBe("buyer");
    expect(repo.cancel).toHaveBeenCalledWith(TX, { id: ORDER, from: status, by: "buyer", reason: service.CANCEL_REASONS.buyer, at: now });
    expect(releaseQuoteForOrder).toHaveBeenCalledWith(TX, { quotationId: QUOTE, at: now });
    expect(repo.insertEvent).toHaveBeenCalledWith(TX, expect.objectContaining({ from: status, to: "cancelled", actor: "buyer" }));
  });

  it("an unpaid online order can still be cancelled (Day 12 rule kept)", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(orderRow());
    vi.mocked(repo.cancel).mockResolvedValue(orderRow({ status: "cancelled", cancelledAt: now, cancelledBy: "buyer" }));
    expect((await service.cancelOrder(BUYER, ORDER, now)).status).toBe("cancelled");
  });

  it("another buyer or the seller cannot cancel: not found, nothing changes", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow());
    await expect(service.cancelOrder(OTHER_BUYER, ORDER, now)).rejects.toMatchObject({ status: 404 });
    await expect(service.cancelOrder(SELLER, ORDER, now)).rejects.toMatchObject({ status: 404 });
    expect(repo.cancel).not.toHaveBeenCalled();
  });

  it.each([
    ["shipped", /already shipped/],
    ["delivered", /no longer be cancelled/],
    ["paid", /already paid/],
  ] as const)("a %s order cannot be cancelled", async (status, message) => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status }));
    await expect(service.cancelOrder(BUYER, ORDER, now)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(message) });
    expect(repo.cancel).not.toHaveBeenCalled();
    expect(releaseQuoteForOrder).not.toHaveBeenCalled();
  });

  it("cancelling twice (double click) gives the same answer without a second event", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "cancelled", cancelledAt: now, cancelledBy: "buyer", cancelReason: "x" }));
    const order = await service.cancelOrder(BUYER, ORDER, now);
    expect(order.status).toBe("cancelled");
    expect(repo.cancel).not.toHaveBeenCalled();
    expect(repo.insertEvent).not.toHaveBeenCalled();
  });

  it("an order the seller declined cannot be 'cancelled' by the buyer afterwards", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "cancelled", cancelledAt: now, cancelledBy: "seller", cancelReason: "Out of stock" }));
    await expect(service.cancelOrder(BUYER, ORDER, now)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/declined/) });
  });
});

// ---------------------------------------------------------------- seller confirms or declines (cash)

describe("confirmOrder", () => {
  it("the seller confirms a placed cash order, with an event, and now sees the address", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow());
    vi.mocked(repo.confirm).mockResolvedValue(cashRow({ status: "confirmed", confirmedAt: now, sellerRespondBy: null }));
    const order = await service.confirmOrder(SELLER, ORDER, now);
    expect(order.status).toBe("confirmed");
    expect(order.delivery).toMatchObject({ phone: "+968 9123 4567", addressLine: "Way 3021, Building 12, Al Khoud" });
    expect(order.sellerRespondBy).toBeNull();
    expect(repo.insertEvent).toHaveBeenCalledWith(TX, expect.objectContaining({ from: "placed", to: "confirmed", actor: "seller", actorUserId: SELLER }));
  });

  it("another seller, or the buyer, cannot confirm: not found", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow());
    await expect(service.confirmOrder(OTHER_SELLER, ORDER, now)).rejects.toMatchObject({ status: 404 });
    await expect(service.confirmOrder(BUYER, ORDER, now)).rejects.toMatchObject({ status: 404 });
    expect(repo.confirm).not.toHaveBeenCalled();
  });

  it("confirming twice (double click) gives the same answer without a second event", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "confirmed", confirmedAt: now, sellerRespondBy: null }));
    expect((await service.confirmOrder(SELLER, ORDER, now)).status).toBe("confirmed");
    expect(repo.confirm).not.toHaveBeenCalled();
    expect(repo.insertEvent).not.toHaveBeenCalled();
  });

  it.each([
    ["buyer", /buyer cancelled/],
    ["system", /not confirmed in time/],
  ] as const)("an order cancelled by the %s cannot be confirmed (race with the cancel)", async (by, message) => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "cancelled", cancelledAt: now, cancelledBy: by, cancelReason: "x", sellerRespondBy: null }));
    await expect(service.confirmOrder(SELLER, ORDER, now)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(message) });
    expect(repo.confirm).not.toHaveBeenCalled();
  });

  it("an online order has nothing to confirm", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(orderRow({ status: "paid", paidAt: now }));
    await expect(service.confirmOrder(SELLER, ORDER, now)).rejects.toMatchObject({ status: 409 });
    expect(repo.confirm).not.toHaveBeenCalled();
  });
});

describe("declineOrder", () => {
  it("the seller declines with a reason: cancelled by the seller, quotation withdrawn (not reopened), event with the reason", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow());
    vi.mocked(repo.cancel).mockResolvedValue(cashRow({ status: "cancelled", cancelledAt: now, cancelledBy: "seller", cancelReason: "Out of stock", sellerRespondBy: null }));
    const order = await service.declineOrder(SELLER, ORDER, "Out of stock", now);
    expect(order).toMatchObject({ status: "cancelled", cancelledBy: "seller", cancelReason: "Out of stock" });
    expect(order.delivery).toBeNull(); // never confirmed: the seller never sees the address
    expect(repo.cancel).toHaveBeenCalledWith(TX, { id: ORDER, from: "placed", by: "seller", reason: "Out of stock", at: now });
    expect(withdrawQuoteForOrder).toHaveBeenCalledWith(TX, { quotationId: QUOTE, at: now });
    expect(releaseQuoteForOrder).not.toHaveBeenCalled();
    expect(repo.insertEvent).toHaveBeenCalledWith(TX, expect.objectContaining({ to: "cancelled", actor: "seller", note: "Out of stock" }));
  });

  it("another seller cannot decline; a confirmed order cannot be declined", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow());
    await expect(service.declineOrder(OTHER_SELLER, ORDER, "No", now)).rejects.toMatchObject({ status: 404 });
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "confirmed", confirmedAt: now, sellerRespondBy: null }));
    await expect(service.declineOrder(SELLER, ORDER, "Changed my mind", now)).rejects.toMatchObject({ status: 409 });
    expect(repo.cancel).not.toHaveBeenCalled();
    expect(withdrawQuoteForOrder).not.toHaveBeenCalled();
  });

  it("declining twice gives the same answer without a second event", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "cancelled", cancelledAt: now, cancelledBy: "seller", cancelReason: "Out of stock" }));
    expect((await service.declineOrder(SELLER, ORDER, "Out of stock", now)).status).toBe("cancelled");
    expect(repo.insertEvent).not.toHaveBeenCalled();
  });

  it("the decline reason must be plain text of 3 to 300 characters", async () => {
    const { orderDeclineSchema } = await import("../../schemas");
    expect(orderDeclineSchema.safeParse({ reason: "No" }).success).toBe(false);
    expect(orderDeclineSchema.safeParse({ reason: "x".repeat(301) }).success).toBe(false);
    expect(orderDeclineSchema.safeParse({ reason: "Out\u0000of stock" }).success).toBe(false);
    expect(orderDeclineSchema.parse({ reason: "  Out of stock  " }).reason).toBe("Out of stock");
  });
});

// ---------------------------------------------------------------- reading

describe("reading orders", () => {
  it("the seller does not see the address of a cash order before confirming it", async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(cashRow());
    const order = await service.getOrder("seller", SELLER, ORDER);
    expect(order.delivery).toBeNull();
    // The buyer always sees their own address.
    expect((await service.getOrder("buyer", BUYER, ORDER)).delivery).not.toBeNull();
  });

  it("the seller does not see the delivery address or phone before the order is paid", async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(orderRow());
    const order = await service.getOrder("seller", SELLER, ORDER);
    expect(order.delivery).toBeNull();
    expect(order.sellerAmount?.amountMinor).toBe(19575);
    expect(order.platformFee?.amountMinor).toBe(925);
  });

  it("the seller sees the delivery details once paid", async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(orderRow({ status: "paid", paidAt: now }));
    const order = await service.getOrder("seller", SELLER, ORDER);
    expect(order.delivery).toMatchObject({ phone: "+968 9123 4567", city: "Muscat", countryName: "Oman" });
  });

  it("another buyer, another seller, or the wrong side gets not found", async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(orderRow());
    await expect(service.getOrder("buyer", OTHER_BUYER, ORDER)).rejects.toMatchObject({ status: 404 });
    await expect(service.getOrder("seller", OTHER_SELLER, ORDER)).rejects.toMatchObject({ status: 404 });
    await expect(service.getOrder("seller", BUYER, ORDER)).rejects.toMatchObject({ status: 404 });
    await expect(service.getOrder("buyer", SELLER, ORDER)).rejects.toMatchObject({ status: 404 });
  });

  it("a tampered list cursor is refused", async () => {
    await expect(service.listOrders("buyer", BUYER, { cursor: "not-a-cursor", limit: 20 })).rejects.toMatchObject({ status: 400 });
  });
});

// ---------------------------------------------------------------- payment hooks and expiry

describe("markOrderPaid and expiry", () => {
  it("marks paid with a system event, only from awaiting payment", async () => {
    vi.mocked(repo.markPaid).mockResolvedValue(orderRow({ status: "paid", paidAt: now }));
    const order = await service.markOrderPaid(TX as never, { orderId: ORDER, at: now });
    expect(order?.status).toBe("paid");
    expect(repo.insertEvent).toHaveBeenCalledWith(TX, expect.objectContaining({ from: "awaiting_payment", to: "paid", actor: "system" }));

    vi.mocked(repo.markPaid).mockResolvedValue(undefined);
    vi.mocked(repo.insertEvent).mockClear();
    expect(await service.markOrderPaid(TX as never, { orderId: ORDER, at: now })).toBeUndefined();
    expect(repo.insertEvent).not.toHaveBeenCalled();
  });

  it("the sweep cancels unpaid orders past their time and makes their quotations valid again", async () => {
    vi.mocked(repo.cancelDue).mockResolvedValueOnce([{ id: ORDER, quotationId: QUOTE }]);
    expect(await service.expireUnpaidOrders(now)).toBe(1);
    expect(releaseQuoteForOrder).toHaveBeenCalledWith(TX, { quotationId: QUOTE, at: now });
    expect(repo.insertEvent).toHaveBeenCalledWith(TX, expect.objectContaining({ to: "cancelled", actor: "system" }));
  });

  it("the sweep cancels cash orders the seller did not answer in time; their quotations are valid again", async () => {
    vi.mocked(repo.cancelUnanswered).mockResolvedValueOnce([
      { id: ORDER, quotationId: QUOTE, number: 1001, buyerUserId: BUYER, sellerUserId: SELLER, buyerName: "Misfar", sellerCompanyName: "DQC", totalAmount: 20500, deliveryDays: 7 },
    ]);
    expect(await service.cancelUnansweredOrders(now)).toBe(1);
    expect(repo.cancelUnanswered).toHaveBeenCalledWith(TX, { now, reason: service.CANCEL_REASONS.unanswered, limit: 100 });
    expect(releaseQuoteForOrder).toHaveBeenCalledWith(TX, { quotationId: QUOTE, at: now });
    expect(repo.insertEvent).toHaveBeenCalledWith(TX, expect.objectContaining({ from: "placed", to: "cancelled", actor: "system", note: service.CANCEL_REASONS.unanswered }));
  });
});

describe("the state machine (one place)", () => {
  it("cash orders: confirm and decline only from placed; the buyer cancels only before shipping", () => {
    const t = service.ORDER_TRANSITIONS;
    expect(t.confirm.from).toEqual(["placed"]);
    expect(t.decline.from).toEqual(["placed"]);
    expect(t.cancel.from).not.toContain("shipped");
    expect(t.cancel.from).not.toContain("delivered");
    expect(t.cancel.from).not.toContain("paid");
  });
});

// ---------------------------------------------------------------- emails (cash orders)

describe("order emails (queued in the same transaction as the change)", () => {
  const sent = () => vi.mocked(sendOrderUpdateEmail).mock.calls.map(([data, tx]) => ({ ...data, tx }));

  it("a placed cash order emails the SELLER with the deadline", async () => {
    await service.createOrder(BUYER, input(), now);
    expect(sent()).toEqual([
      expect.objectContaining({ to: "s@example.test", side: "seller", kind: "placed", orderReference: "OR-1001", counterpartName: "Misfar", total: "20.500 OMR", tx: TX }),
    ]);
    expect(sent()[0]!.respondBy).toMatch(/Nov.*\(Oman time\)/);
  });

  it("a double submit sends nothing new", async () => {
    vi.mocked(repo.findByKey).mockResolvedValue(cashRow());
    await service.createOrder(BUYER, input(), now);
    expect(sendOrderUpdateEmail).not.toHaveBeenCalled();
  });

  it("confirm emails the BUYER; a repeated confirm sends nothing", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow());
    vi.mocked(repo.confirm).mockResolvedValue(cashRow({ status: "confirmed", confirmedAt: now, sellerRespondBy: null }));
    await service.confirmOrder(SELLER, ORDER, now);
    expect(sent()).toEqual([expect.objectContaining({ to: "b@example.test", side: "buyer", kind: "confirmed", counterpartName: "DQC", tx: TX })]);
    vi.mocked(sendOrderUpdateEmail).mockClear();
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "confirmed", confirmedAt: now, sellerRespondBy: null }));
    await service.confirmOrder(SELLER, ORDER, now);
    expect(sendOrderUpdateEmail).not.toHaveBeenCalled();
  });

  it("decline emails the BUYER with the seller's reason", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow());
    vi.mocked(repo.cancel).mockResolvedValue(cashRow({ status: "cancelled", cancelledAt: now, cancelledBy: "seller", cancelReason: "Out of stock" }));
    await service.declineOrder(SELLER, ORDER, "Out of stock", now);
    expect(sent()).toEqual([expect.objectContaining({ to: "b@example.test", kind: "declined", reason: "Out of stock", tx: TX })]);
  });

  it("a buyer's cancel of a cash order emails the SELLER; an online order's does not", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "confirmed", confirmedAt: now }));
    vi.mocked(repo.cancel).mockResolvedValue(cashRow({ status: "cancelled", cancelledAt: now, cancelledBy: "buyer" }));
    await service.cancelOrder(BUYER, ORDER, now);
    expect(sent()).toEqual([expect.objectContaining({ to: "s@example.test", side: "seller", kind: "cancelled", reason: null })]);
    vi.mocked(sendOrderUpdateEmail).mockClear();
    vi.mocked(repo.lockOrder).mockResolvedValue(orderRow());
    vi.mocked(repo.cancel).mockResolvedValue(orderRow({ status: "cancelled", cancelledAt: now, cancelledBy: "buyer" }));
    await service.cancelOrder(BUYER, ORDER, now);
    expect(sendOrderUpdateEmail).not.toHaveBeenCalled();
  });

  it("a refused change (wrong seller, invalid step) sends nothing", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow());
    await expect(service.confirmOrder(OTHER_SELLER, ORDER, now)).rejects.toMatchObject({ status: 404 });
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "shipped" }));
    await expect(service.cancelOrder(BUYER, ORDER, now)).rejects.toMatchObject({ status: 409 });
    expect(sendOrderUpdateEmail).not.toHaveBeenCalled();
  });

  it("the lapse sweep emails BOTH sides", async () => {
    vi.mocked(repo.cancelUnanswered).mockResolvedValueOnce([
      { id: ORDER, quotationId: QUOTE, number: 1001, buyerUserId: BUYER, sellerUserId: SELLER, buyerName: "Misfar", sellerCompanyName: "DQC", totalAmount: 20500, deliveryDays: 7 },
    ]);
    await service.cancelUnansweredOrders(now);
    expect(sent().map((mail) => [mail.side, mail.kind, mail.to])).toEqual([
      ["buyer", "lapsed", "b@example.test"],
      ["seller", "lapsed", "s@example.test"],
    ]);
  });
});

// ---------------------------------------------------------------- fulfilment (Day 14)

describe("fulfilment: seller steps", () => {
  const confirmed = () => cashRow({ status: "confirmed", confirmedAt: now, sellerRespondBy: null });
  beforeEach(() => {
    vi.mocked(repo.advance).mockImplementation(async (_tx, input) => cashRow({ status: input.to, confirmedAt: now, sellerRespondBy: null, ...input.fields }));
  });
  const sent = () => vi.mocked(sendOrderUpdateEmail).mock.calls.map(([data]) => ({ kind: data.kind, side: data.side, reason: data.reason }));

  it("pack: confirmed -> packed, event, no email", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(confirmed());
    const order = await service.packOrder(SELLER, ORDER, now);
    expect(order.status).toBe("packed");
    expect(repo.advance).toHaveBeenCalledWith(TX, { id: ORDER, from: "confirmed", to: "packed", fields: { packedAt: now }, at: now });
    expect(repo.insertEvent).toHaveBeenCalledWith(TX, expect.objectContaining({ from: "confirmed", to: "packed", actor: "seller" }));
    expect(sendOrderUpdateEmail).not.toHaveBeenCalled();
  });

  it("ship (straight after confirming is fine): courier and tracking saved, buyer emailed with them", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(confirmed());
    const order = await service.shipOrder(SELLER, ORDER, { courier: "Aramex", trackingNumber: "AX123" }, now);
    expect(order).toMatchObject({ status: "shipped", courier: "Aramex", trackingNumber: "AX123" });
    expect(sent()).toEqual([{ kind: "shipped", side: "buyer", reason: "Aramex, tracking AX123" }]);
  });

  it("deliver: shipped -> delivered with cash received; completes by itself 3 days later; buyer emailed", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "shipped", shippedAt: now }));
    const order = await service.deliverOrder(SELLER, ORDER, now);
    expect(order.status).toBe("delivered");
    expect(order.completeAfter).toBe(new Date(now.getTime() + 3 * 86_400_000).toISOString());
    expect(sent()).toEqual([{ kind: "delivered", side: "buyer", reason: null }]);
  });

  it("refused at the door: shipped -> refused with the seller's note, buyer emailed", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "shipped", shippedAt: now }));
    const order = await service.refuseOrder(SELLER, ORDER, "Buyer not at the address", now);
    expect(order).toMatchObject({ status: "refused", refuseReason: "Buyer not at the address" });
    expect(sent()).toEqual([{ kind: "refused", side: "buyer", reason: "Buyer not at the address" }]);
  });

  it.each([
    ["deliver before shipping", () => service.deliverOrder(SELLER, ORDER, now), "confirmed"],
    ["pack a placed order (not confirmed)", () => service.packOrder(SELLER, ORDER, now), "placed"],
    ["ship a cancelled order", () => service.shipOrder(SELLER, ORDER, { courier: null, trackingNumber: null }, now), "cancelled"],
    ["refuse a delivered order", () => service.refuseOrder(SELLER, ORDER, "x x x", now), "delivered"],
  ] as const)("refused: %s", async (_label, call, status) => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status, confirmedAt: status === "placed" ? null : now }));
    await expect(call()).rejects.toMatchObject({ status: 409 });
    expect(repo.advance).not.toHaveBeenCalled();
    expect(sendOrderUpdateEmail).not.toHaveBeenCalled();
  });

  it("another seller, or a buyer, cannot make a step: not found", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(confirmed());
    await expect(service.shipOrder(OTHER_SELLER, ORDER, { courier: null, trackingNumber: null }, now)).rejects.toMatchObject({ status: 404 });
    await expect(service.packOrder(BUYER, ORDER, now)).rejects.toMatchObject({ status: 404 });
    expect(repo.advance).not.toHaveBeenCalled();
  });

  it("a repeated click on a step already done: same answer, no second event or email", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "shipped", shippedAt: now }));
    expect((await service.shipOrder(SELLER, ORDER, { courier: null, trackingNumber: null }, now)).status).toBe("shipped");
    expect(repo.insertEvent).not.toHaveBeenCalled();
    expect(sendOrderUpdateEmail).not.toHaveBeenCalled();
  });

  it("an online order cannot be marked 'delivered and cash received'", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(orderRow({ status: "shipped", paidAt: now }));
    await expect(service.deliverOrder(SELLER, ORDER, now)).rejects.toThrow();
    expect(repo.advance).not.toHaveBeenCalled();
  });

  it("the buyer cannot cancel once shipped", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "shipped" }));
    await expect(service.cancelOrder(BUYER, ORDER, now)).rejects.toMatchObject({ status: 409 });
  });
});

describe("fulfilment: buyer receives or reports a problem", () => {
  beforeEach(() => {
    vi.mocked(repo.advance).mockImplementation(async (_tx, input) => cashRow({ status: input.to, ...input.fields }));
  });

  it("confirm receipt: delivered -> completed, the seller emailed", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "delivered", deliveredAt: now, completeAfter: now }));
    const order = await service.receiveOrder(BUYER, ORDER, now);
    expect(order.status).toBe("completed");
    expect(repo.advance).toHaveBeenCalledWith(TX, expect.objectContaining({ from: "delivered", to: "completed", fields: { completedAt: now, completedBy: "buyer", completeAfter: null } }));
    expect(vi.mocked(sendOrderUpdateEmail).mock.calls[0]![0]).toMatchObject({ kind: "completed", side: "seller" });
  });

  it("confirm receipt before delivery is refused; another buyer gets not found", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "shipped" }));
    await expect(service.receiveOrder(BUYER, ORDER, now)).rejects.toMatchObject({ status: 409 });
    await expect(service.receiveOrder(OTHER_BUYER, ORDER, now)).rejects.toMatchObject({ status: 404 });
    expect(repo.advance).not.toHaveBeenCalled();
  });

  it("confirm receipt is refused while a problem report is open (Muhrak closes it); allowed once resolved", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "delivered", deliveredAt: now, problemReportedAt: now, problemNote: "Wrong part" }));
    await expect(service.receiveOrder(BUYER, ORDER, now)).rejects.toMatchObject({ status: 409 });
    expect(repo.advance).not.toHaveBeenCalled();
    expect(sendOrderUpdateEmail).not.toHaveBeenCalled();
    vi.mocked(repo.lockOrder).mockResolvedValue(
      cashRow({ status: "delivered", deliveredAt: now, problemReportedAt: now, problemNote: "Wrong part", problemResolvedAt: now, problemResolution: "Sorted" }),
    );
    expect((await service.receiveOrder(BUYER, ORDER, now)).status).toBe("completed");
  });

  it("report a problem once shipped or delivered: noted, auto-complete stopped, seller AND admins emailed", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "delivered", deliveredAt: now, completeAfter: now }));
    vi.mocked(repo.markProblem).mockResolvedValue(cashRow({ status: "delivered", problemReportedAt: now, problemNote: "Wrong part delivered", completeAfter: null }));
    const order = await service.reportProblem(BUYER, ORDER, "Wrong part delivered", now);
    expect(order).toMatchObject({ problemNote: "Wrong part delivered", completeAfter: null });
    const mails = vi.mocked(sendOrderUpdateEmail).mock.calls.map(([data, tx]) => ({ to: data.to, side: data.side, kind: data.kind, reason: data.reason, tx }));
    expect(mails).toEqual([
      { to: "s@example.test", side: "seller", kind: "problem", reason: "Wrong part delivered", tx: TX },
      { to: "admin@example.test", side: "admin", kind: "problem", reason: "Wrong part delivered", tx: TX },
    ]);
  });

  it("a problem can be reported only once (second time: same answer, nothing sent)", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "delivered", problemReportedAt: now, problemNote: "x" }));
    await service.reportProblem(BUYER, ORDER, "Another complaint here", now);
    expect(repo.markProblem).not.toHaveBeenCalled();
    expect(sendOrderUpdateEmail).not.toHaveBeenCalled();
  });

  it.each(["placed", "confirmed", "completed", "cancelled"] as const)("no problem report on a %s order", async (status) => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status }));
    await expect(service.reportProblem(BUYER, ORDER, "Something is wrong", now)).rejects.toMatchObject({ status: 409 });
    expect(repo.markProblem).not.toHaveBeenCalled();
  });

  it("the seller cannot report a problem as the buyer", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(cashRow({ status: "delivered" }));
    await expect(service.reportProblem(SELLER, ORDER, "Something is wrong", now)).rejects.toMatchObject({ status: 404 });
  });

  it("the auto-complete sweep completes due orders and emails each seller", async () => {
    vi.mocked(repo.completeDue).mockResolvedValueOnce([cashRow({ status: "completed", completedAt: now })]);
    expect(await service.completeDueOrders(now)).toBe(1);
    expect(repo.insertEvent).toHaveBeenCalledWith(TX, expect.objectContaining({ from: "delivered", to: "completed", actor: "system" }));
    expect(vi.mocked(sendOrderUpdateEmail).mock.calls[0]![0]).toMatchObject({ kind: "completed", side: "seller" });
  });

  it("input limits: problem note 10-1000 plain characters; ship fields optional", async () => {
    const { orderProblemSchema, orderShipSchema } = await import("../../schemas");
    expect(orderProblemSchema.safeParse({ note: "too short" }).success).toBe(false);
    expect(orderProblemSchema.safeParse({ note: "x".repeat(1001) }).success).toBe(false);
    expect(orderShipSchema.parse({})).toEqual({ courier: null, trackingNumber: null });
    expect(orderShipSchema.parse({ courier: " Aramex ", trackingNumber: "" })).toEqual({ courier: "Aramex", trackingNumber: null });
  });
});
