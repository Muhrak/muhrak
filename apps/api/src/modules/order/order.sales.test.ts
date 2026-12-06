import { beforeEach, describe, expect, it, vi } from "vitest";
import { sellerSalesQuerySchema } from "../../schemas";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
  });
});

vi.mock("./order.repository", () => ({
  sellerReceivedByDay: vi.fn(),
  sellerOpenOrders: vi.fn(),
  sellerOutcomes: vi.fn(),
}));
vi.mock("../auth", () => ({}));
vi.mock("../quotation", () => ({}));
vi.mock("../rfq", () => ({}));
vi.mock("../notification", () => ({}));
vi.mock("../audit", () => ({}));

const repo = await import("./order.repository");
const { getSellerSalesSummary, salesPeriods, omanDay } = await import("./order.service");

const SELLER = "33333333-3333-4333-8333-333333333333";
// 6 Dec 2026, 22:30 in Oman (18:30 UTC).
const now = new Date("2026-12-06T18:30:00.000Z");

const NO_OPEN = { toConfirm: 0, toConfirmValue: "0", onTheWay: 0, onTheWayValue: "0", openProblems: 0 };
const NO_OUTCOMES = { placed: 0, delivered: 0, cancelled: 0, refused: 0, refunded: 0 };

function day(dayKey: string, orders: number, total: number, vat = 0, fees = 0) {
  return { day: dayKey, orders, total: String(total), vat: String(vat), fees: String(fees), kept: String(total - fees) };
}

beforeEach(() => {
  vi.mocked(repo.sellerReceivedByDay).mockReset().mockResolvedValue([]);
  vi.mocked(repo.sellerOpenOrders).mockReset().mockResolvedValue(NO_OPEN);
  vi.mocked(repo.sellerOutcomes).mockReset().mockResolvedValue(NO_OUTCOMES);
});

describe("salesPeriods", () => {
  it("counts days in Oman time (UTC+4): 22:30 UTC is already the next day", () => {
    expect(omanDay(new Date("2026-12-06T19:59:59.000Z"))).toBe("2026-12-06");
    expect(omanDay(new Date("2026-12-06T20:00:00.000Z"))).toBe("2026-12-07");
  });

  it("30 days: one period a day, today last, starting at Oman midnight", () => {
    const { from, starts } = salesPeriods("30d", now);
    expect(starts).toHaveLength(30);
    expect(starts.at(-1)).toBe("2026-12-06");
    expect(starts[0]).toBe("2026-11-07");
    expect(from.toISOString()).toBe("2026-11-06T20:00:00.000Z");
  });

  it("90 days: 13 weeks of 7 days, the last one holding today", () => {
    const { starts } = salesPeriods("90d", now);
    expect(starts).toHaveLength(13);
    expect(starts[0]).toBe("2026-09-07");
    expect(starts.at(-1)).toBe("2026-11-30");
  });

  it("12 months: this month and the 11 before, across the new year", () => {
    const { starts } = salesPeriods("12m", new Date("2027-02-10T08:00:00.000Z"));
    expect(starts).toHaveLength(12);
    expect(starts[0]).toBe("2026-03-01");
    expect(starts.at(-1)).toBe("2027-02-01");
  });
});

describe("getSellerSalesSummary", () => {
  it("reads only the signed-in seller's orders, in OMR, for the range and the one before", async () => {
    await getSellerSalesSummary(SELLER, "30d", now);
    const from = new Date("2026-11-06T20:00:00.000Z");
    const previousFrom = new Date(from.getTime() - (now.getTime() - from.getTime()));
    expect(repo.sellerReceivedByDay).toHaveBeenCalledWith({ sellerUserId: SELLER, currency: "OMR", from, to: now });
    expect(repo.sellerReceivedByDay).toHaveBeenCalledWith({ sellerUserId: SELLER, currency: "OMR", from: previousFrom, to: from });
    expect(repo.sellerOpenOrders).toHaveBeenCalledWith({ sellerUserId: SELLER, currency: "OMR" });
    expect(repo.sellerOutcomes).toHaveBeenCalledWith({ sellerUserId: SELLER, from, to: now });
  });

  it("adds up received money exactly in baisa: VAT, Muhrak's fee and what the seller keeps", async () => {
    vi.mocked(repo.sellerReceivedByDay).mockResolvedValueOnce([day("2026-12-01", 2, 16_013, 763, 100), day("2026-12-06", 1, 2_625_000)]).mockResolvedValueOnce([day("2026-10-20", 1, 5_000)]);
    const summary = await getSellerSalesSummary(SELLER, "30d", now);
    expect(summary.received).toEqual({
      total: { amountMinor: 2_641_013, currency: "OMR" },
      beforeVat: { amountMinor: 2_640_250, currency: "OMR" },
      vat: { amountMinor: 763, currency: "OMR" },
      muhrakFees: { amountMinor: 100, currency: "OMR" },
      youKeep: { amountMinor: 2_640_913, currency: "OMR" },
      orders: 3,
      // 2,641,013 / 3 = 880,337.67: rounded down to the baisa.
      averageOrder: { amountMinor: 880_337, currency: "OMR" },
      previousTotal: { amountMinor: 5_000, currency: "OMR" },
    });
  });

  it("puts each day in its period and keeps empty periods", async () => {
    vi.mocked(repo.sellerReceivedByDay).mockResolvedValueOnce([day("2026-09-07", 1, 1_000), day("2026-09-13", 1, 2_000), day("2026-09-14", 1, 4_000), day("2026-12-06", 1, 8_000)]);
    const { series } = await getSellerSalesSummary(SELLER, "90d", now);
    expect(series).toHaveLength(13);
    expect(series[0]).toEqual({ start: "2026-09-07", received: { amountMinor: 3_000, currency: "OMR" }, orders: 2 });
    expect(series[1]).toEqual({ start: "2026-09-14", received: { amountMinor: 4_000, currency: "OMR" }, orders: 1 });
    expect(series[5]!.received.amountMinor).toBe(0);
    expect(series.at(-1)).toEqual({ start: "2026-11-30", received: { amountMinor: 8_000, currency: "OMR" }, orders: 1 });
    expect(series.reduce((sum, period) => sum + period.received.amountMinor, 0)).toBe(15_000);
  });

  it("with no sales: zeros, no average, no success rate", async () => {
    const summary = await getSellerSalesSummary(SELLER, "12m", now);
    expect(summary.received.total.amountMinor).toBe(0);
    expect(summary.received.averageOrder).toBeNull();
    expect(summary.outcomes.successRate).toBeNull();
    expect(summary.series).toHaveLength(12);
  });

  it("open orders and outcomes: success rate over the orders that ended", async () => {
    vi.mocked(repo.sellerOpenOrders).mockResolvedValue({ toConfirm: 2, toConfirmValue: "41000", onTheWay: 1, onTheWayValue: "2625000", openProblems: 1 });
    vi.mocked(repo.sellerOutcomes).mockResolvedValue({ placed: 10, delivered: 6, cancelled: 2, refused: 1, refunded: 0 });
    const summary = await getSellerSalesSummary(SELLER, "30d", now);
    expect(summary.open).toEqual({
      toConfirm: { orders: 2, value: { amountMinor: 41_000, currency: "OMR" } },
      inProgress: { orders: 1, value: { amountMinor: 2_625_000, currency: "OMR" } },
      openProblems: 1,
    });
    // 6 of the 9 that ended (one is still open): 67 %.
    expect(summary.outcomes).toEqual({ placed: 10, delivered: 6, cancelled: 2, refused: 1, successRate: 67 });
  });

  it("refuses a sum that is not an exact whole number (never shows a wrong amount)", async () => {
    vi.mocked(repo.sellerReceivedByDay).mockResolvedValueOnce([day("2026-12-01", 1, 0), { ...day("2026-12-02", 1, 0), total: "99999999999999999999" }]);
    await expect(getSellerSalesSummary(SELLER, "30d", now)).rejects.toThrow();
    vi.mocked(repo.sellerReceivedByDay).mockReset().mockResolvedValue([]);
    vi.mocked(repo.sellerOpenOrders).mockResolvedValue({ ...NO_OPEN, onTheWayValue: "-5" });
    await expect(getSellerSalesSummary(SELLER, "30d", now)).rejects.toThrow();
  });
});

describe("sellerSalesQuerySchema", () => {
  it("defaults to 30 days and accepts only the three ranges", () => {
    expect(sellerSalesQuerySchema.parse({})).toEqual({ range: "30d" });
    expect(sellerSalesQuerySchema.parse({ range: "12m" })).toEqual({ range: "12m" });
    expect(sellerSalesQuerySchema.safeParse({ range: "all" }).success).toBe(false);
    expect(sellerSalesQuerySchema.safeParse({ range: "30d; drop table orders" }).success).toBe(false);
  });

  it("takes no seller id from the request (the seller is the signed-in user)", () => {
    expect(sellerSalesQuerySchema.parse({ range: "30d", sellerUserId: "44444444-4444-4444-8444-444444444444" })).toEqual({ range: "30d" });
  });
});
