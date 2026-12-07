import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderRow } from "../../db/schema";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
  });
});

const TX = { tx: true };
vi.mock("./order.repository", () => ({
  inTransaction: vi.fn(async (work: (tx: unknown) => unknown) => work(TX)),
  findOrder: vi.fn(),
  lockOrder: vi.fn(),
  insertEvent: vi.fn(),
  cancel: vi.fn(),
  advance: vi.fn(),
  resolveProblem: vi.fn(),
  findEvents: vi.fn(async () => []),
  listForAdmin: vi.fn(async () => []),
  statsForAdmin: vi.fn(),
}));
vi.mock("../auth", () => ({
  getUsersByIds: vi.fn(async () => [
    { id: BUYER, role: "buyer", fullName: "Misfar", email: "b@example.test" },
    { id: SELLER, role: "seller", fullName: "Sami", email: "s@example.test" },
  ]),
  getAdminContacts: vi.fn(async () => []),
  confirmPassword: vi.fn(),
}));
vi.mock("../audit", () => ({ recordAudit: vi.fn() }));
vi.mock("../quotation", () => ({
  getQuoteForOrder: vi.fn(),
  getQuoteReferences: vi.fn(async () => new Map()),
  acceptQuoteForOrder: vi.fn(),
  releaseQuoteForOrder: vi.fn(),
  withdrawQuoteForOrder: vi.fn(),
}));
vi.mock("../rfq", () => ({ lockRfqForOrder: vi.fn() }));
vi.mock("../notification", () => ({ sendOrderUpdateEmail: vi.fn() }));

const BUYER = "11111111-1111-4111-8111-111111111111";
const SELLER = "33333333-3333-4333-8333-333333333333";
const ADMIN = { userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", ip: "1.2.3.4" };
const ORDER = "99999999-9999-4999-8999-999999999999";
const QUOTE = "55555555-5555-4555-8555-555555555555";
const now = new Date("2026-11-29T08:00:00.000Z");

const repo = await import("./order.repository");
const { confirmPassword } = await import("../auth");
const { recordAudit } = await import("../audit");
const { withdrawQuoteForOrder } = await import("../quotation");
const { sendOrderUpdateEmail } = await import("../notification");
const svc = await import("./order.service");
const { adminResolveProblemSchema, adminOrderListQuerySchema } = await import("../../schemas");

function row(overrides: Partial<OrderRow> = {}): OrderRow {
  return {
    id: ORDER, number: 1001, buyerUserId: BUYER, sellerUserId: SELLER, rfqId: QUOTE, quotationId: QUOTE, orderKey: QUOTE,
    status: "confirmed", paymentMethod: "cash_on_delivery", currency: "OMR",
    subtotalAmount: 18500, shippingAmount: 2000, vatRateBp: 0, vatAmount: 0, totalAmount: 20500,
    platformFeeBp: 0, platformFeeAmount: 0, sellerAmount: 20500, deliveryDays: 7,
    sellerCompanyName: "DQC", buyerName: "Misfar", recipientName: "Misfar", recipientPhone: "+968 9123 4567",
    addressLine: "Way 3021", deliveryNotes: null, deliveryCity: "Muscat", deliveryCountry: "OM",
    paymentDueAt: null, paidAt: null, sellerRespondBy: null, confirmedAt: now, packedAt: null, shippedAt: null,
    courier: null, trackingNumber: null, deliveredAt: null, completeAfter: null, completedAt: null, completedBy: null,
    refusedAt: null, refuseReason: null, problemReportedAt: null, problemNote: null,
    problemResolvedAt: null, problemResolvedBy: null, problemResolution: null,
    cancelledAt: null, cancelledBy: null, cancelReason: null, createdAt: now, updatedAt: now,
    ...overrides,
  } as OrderRow;
}
const delivered = (extra: Partial<OrderRow> = {}) => row({ status: "delivered", deliveredAt: now, problemReportedAt: now, problemNote: "Wrong part delivered", ...extra });
const mails = () => vi.mocked(sendOrderUpdateEmail).mock.calls.map(([data]) => `${data.side}:${data.kind}:${data.reason}`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(confirmPassword).mockResolvedValue(undefined);
  vi.mocked(repo.cancel).mockImplementation(async (_tx, input) => row({ status: "cancelled", cancelledAt: now, cancelledBy: input.by, cancelReason: input.reason }));
  vi.mocked(repo.resolveProblem).mockImplementation(async (_tx, input) => delivered({ problemResolvedAt: now, problemResolution: input.note }));
  vi.mocked(repo.advance).mockImplementation(async (_tx, input) => delivered({ status: input.to }));
});

describe("admin cancels an order", () => {
  it("running cash order: cancelled by admin, quotation withdrawn, event + audit + both sides emailed with the reason", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(row());
    vi.mocked(repo.findOrder).mockResolvedValue(row({ status: "cancelled", cancelledAt: now, cancelledBy: "admin", cancelReason: "Seller suspended for fraud" }));
    const detail = await svc.adminCancelOrder(ADMIN, ORDER, { reason: "Seller suspended for fraud", password: "pw" }, now);
    expect(confirmPassword).toHaveBeenCalledWith(ADMIN.userId, "pw", "admin");
    expect(repo.cancel).toHaveBeenCalledWith(TX, expect.objectContaining({ by: "admin", from: "confirmed", reason: "Seller suspended for fraud" }));
    expect(withdrawQuoteForOrder).toHaveBeenCalledWith(TX, { quotationId: QUOTE, at: now });
    expect(repo.insertEvent).toHaveBeenCalledWith(TX, expect.objectContaining({ actor: "admin", actorUserId: ADMIN.userId, to: "cancelled" }));
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "order.cancelled_by_admin", entityId: ORDER }), TX);
    expect(mails()).toEqual(["buyer:admin_cancelled:Seller suspended for fraud", "seller:admin_cancelled:Seller suspended for fraud"]);
    expect(detail.order.cancelledBy).toBe("admin");
  });

  it("wrong admin password: nothing locked or changed", async () => {
    vi.mocked(confirmPassword).mockRejectedValue(Object.assign(new Error("no"), { status: 403 }));
    await expect(svc.adminCancelOrder(ADMIN, ORDER, { reason: "Seller suspended", password: "bad" }, now)).rejects.toMatchObject({ status: 403 });
    expect(repo.lockOrder).not.toHaveBeenCalled();
    expect(repo.cancel).not.toHaveBeenCalled();
  });

  it.each([
    ["a completed order", row({ status: "completed" })],
    ["an already cancelled order (double click)", row({ status: "cancelled", cancelledAt: now })],
    ["a delivered order with no open problem (cash already paid)", row({ status: "delivered", deliveredAt: now })],
    ["a paid online order (needs a refund)", row({ status: "paid", paymentMethod: "online", paidAt: now })],
  ])("refused: %s", async (_label, current) => {
    vi.mocked(repo.lockOrder).mockResolvedValue(current);
    await expect(svc.adminCancelOrder(ADMIN, ORDER, { reason: "Reason long enough", password: "pw" }, now)).rejects.toMatchObject({ status: 409 });
    expect(repo.cancel).not.toHaveBeenCalled();
    expect(sendOrderUpdateEmail).not.toHaveBeenCalled();
  });

  it("unknown order: 404", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(undefined);
    await expect(svc.adminCancelOrder(ADMIN, ORDER, { reason: "Reason long enough", password: "pw" }, now)).rejects.toMatchObject({ status: 404 });
  });
});

describe("admin resolves a problem report", () => {
  beforeEach(() => vi.mocked(repo.findOrder).mockResolvedValue(delivered({ problemResolvedAt: now, problemResolution: "x" })));

  it("complete: delivered -> completed, problem closed, both sides emailed the decision", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(delivered());
    await svc.resolveOrderProblem(ADMIN, ORDER, { outcome: "complete", note: "Seller showed the right part was sent", password: "pw" }, now);
    expect(repo.advance).toHaveBeenCalledWith(TX, expect.objectContaining({ from: "delivered", to: "completed", fields: expect.objectContaining({ completedBy: "admin" }) }));
    expect(repo.resolveProblem).toHaveBeenCalledWith(TX, expect.objectContaining({ by: ADMIN.userId, note: "The order is complete. Seller showed the right part was sent" }));
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "order.problem_resolved", details: expect.objectContaining({ outcome: "complete" }) }), TX);
    expect(mails().map((m) => m.split(":").slice(0, 2).join(":"))).toEqual(["buyer:resolved", "seller:resolved"]);
  });

  it("cancel: the order is cancelled by admin and the quotation withdrawn", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(delivered());
    await svc.resolveOrderProblem(ADMIN, ORDER, { outcome: "cancel", note: "Buyer returned the wrong part", password: "pw" }, now);
    expect(repo.cancel).toHaveBeenCalledWith(TX, expect.objectContaining({ by: "admin", from: "delivered" }));
    expect(withdrawQuoteForOrder).toHaveBeenCalled();
    expect(repo.resolveProblem).toHaveBeenCalledWith(TX, expect.objectContaining({ completeAfter: null }));
  });

  it("continue on a delivered order: auto-complete restarts (3 days)", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(delivered());
    await svc.resolveOrderProblem(ADMIN, ORDER, { outcome: "continue", note: "Missing bolt sent separately", password: "pw" }, now);
    expect(repo.resolveProblem).toHaveBeenCalledWith(TX, expect.objectContaining({ completeAfter: new Date(now.getTime() + 3 * 86_400_000) }));
    expect(repo.advance).not.toHaveBeenCalled();
    expect(repo.cancel).not.toHaveBeenCalled();
  });

  it("complete is refused for a shipped order (not delivered yet)", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(delivered({ status: "shipped", deliveredAt: null }));
    await expect(svc.resolveOrderProblem(ADMIN, ORDER, { outcome: "complete", note: "Looks fine to me here", password: "pw" }, now)).rejects.toMatchObject({ status: 409 });
    expect(repo.advance).not.toHaveBeenCalled();
  });

  it("no open problem (none reported, or already resolved): 409, nothing written", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(row({ status: "delivered" }));
    await expect(svc.resolveOrderProblem(ADMIN, ORDER, { outcome: "continue", note: "Nothing to see here", password: "pw" }, now)).rejects.toMatchObject({ status: 409 });
    vi.mocked(repo.lockOrder).mockResolvedValue(delivered({ problemResolvedAt: now }));
    await expect(svc.resolveOrderProblem(ADMIN, ORDER, { outcome: "continue", note: "Resolving again now", password: "pw" }, now)).rejects.toMatchObject({ status: 409 });
    expect(repo.resolveProblem).not.toHaveBeenCalled();
    expect(sendOrderUpdateEmail).not.toHaveBeenCalled();
  });

  it("input: decision note 10-1000 plain characters, a known outcome, a password", () => {
    expect(adminResolveProblemSchema.safeParse({ outcome: "refund", note: "x".repeat(20), password: "pw" }).success).toBe(false);
    expect(adminResolveProblemSchema.safeParse({ outcome: "complete", note: "short", password: "pw" }).success).toBe(false);
    expect(adminResolveProblemSchema.safeParse({ outcome: "complete", note: "x".repeat(20), password: "" }).success).toBe(false);
  });
});

describe("internal notes and the detail page", () => {
  it("a note is an internal event: no email, status unchanged", async () => {
    vi.mocked(repo.lockOrder).mockResolvedValue(row());
    vi.mocked(repo.findOrder).mockResolvedValue(row());
    await svc.addOrderNoteForAdmin(ADMIN, ORDER, { note: "Called the seller" }, now);
    expect(repo.insertEvent).toHaveBeenCalledWith(TX, expect.objectContaining({ from: "confirmed", to: "confirmed", internal: true, note: "Called the seller" }));
    expect(sendOrderUpdateEmail).not.toHaveBeenCalled();
  });

  it("the admin sees the address and lists only the actions that fit", async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(delivered());
    const detail = await svc.getOrderForAdmin(ORDER);
    expect(detail.order.delivery?.addressLine).toBe("Way 3021");
    expect(detail.actions).toEqual({ cancel: true, resolve: ["complete", "cancel", "continue"] });
    vi.mocked(repo.findOrder).mockResolvedValue(row({ status: "completed" }));
    expect((await svc.getOrderForAdmin(ORDER)).actions).toEqual({ cancel: false, resolve: [] });
  });

  it("search: an order number is matched exactly, other text as an escaped pattern", async () => {
    await svc.listOrdersForAdmin(adminOrderListQuerySchema.parse({ q: "OR-1001" }));
    expect(vi.mocked(repo.listForAdmin).mock.calls[0]![0]).toMatchObject({ number: 1001, pattern: undefined });
    await svc.listOrdersForAdmin(adminOrderListQuerySchema.parse({ q: "Al_Najd%" }));
    expect(vi.mocked(repo.listForAdmin).mock.calls[1]![0]).toMatchObject({ number: undefined, pattern: "%Al\\_Najd\\%%" });
    expect(adminOrderListQuerySchema.safeParse({ view: "deleted" }).success).toBe(false);
  });
});
