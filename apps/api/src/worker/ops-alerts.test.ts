import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
  });
});

vi.mock("../modules/auth", () => ({ getAdminContacts: vi.fn() }));
vi.mock("../modules/notification", () => ({ sendOpsAlertEmail: vi.fn() }));
vi.mock("../shared/jobs", () => ({ countFailedJobs: vi.fn() }));

const { getAdminContacts } = await import("../modules/auth");
const { sendOpsAlertEmail } = await import("../modules/notification");
const { countFailedJobs } = await import("../shared/jobs");
const { recordServerError, routeLabel, takeServerErrors, OPS_ALERT_MS } = await import("../shared/ops-alerts");
const { checkOpsAlerts, resetOpsAlerts } = await import("./ops-alerts");
const { renderEmail } = await import("./email/templates");

const start = new Date("2026-12-07T10:00:00.000Z");
const later = new Date(start.getTime() + OPS_ALERT_MS);

beforeEach(() => {
  vi.clearAllMocks();
  takeServerErrors();
  resetOpsAlerts(start);
  vi.mocked(countFailedJobs).mockResolvedValue([]);
  vi.mocked(getAdminContacts).mockResolvedValue([
    { email: "a@muhrak.test", fullName: "Admin A" },
    { email: "b@muhrak.test", fullName: "Admin B" },
  ]);
});

describe("routeLabel", () => {
  it("keeps the route pattern only: ids, numbers and the query string are dropped", () => {
    expect(routeLabel("get", "/v1/seller/rfqs/5a3b1e00-0000-4000-8000-000000000001?token=secret&email=x@y.z")).toBe("GET /v1/seller/rfqs/:id");
    expect(routeLabel("POST", "/v1/admin/orders/1234/notes")).toBe("POST /v1/admin/orders/:n/notes");
  });
});

describe("checkOpsAlerts", () => {
  it("sends nothing when nothing went wrong", async () => {
    await checkOpsAlerts(later);
    expect(sendOpsAlertEmail).not.toHaveBeenCalled();
  });

  it("waits for the full period before checking", async () => {
    recordServerError("GET", "/v1/x");
    await checkOpsAlerts(new Date(start.getTime() + OPS_ALERT_MS - 1));
    expect(sendOpsAlertEmail).not.toHaveBeenCalled();
    expect(countFailedJobs).not.toHaveBeenCalled();
  });

  it("emails every admin once with the counts, then starts again from zero", async () => {
    recordServerError("GET", "/v1/buyer/orders/5a3b1e00-0000-4000-8000-000000000001");
    recordServerError("GET", "/v1/buyer/orders/5a3b1e00-0000-4000-8000-000000000002");
    recordServerError("POST", "/v1/seller/quotes");
    vi.mocked(countFailedJobs).mockResolvedValue([{ queue: "ai", name: "identify", count: 2 }]);

    await checkOpsAlerts(later);
    expect(countFailedJobs).toHaveBeenCalledWith(start, later);
    expect(sendOpsAlertEmail).toHaveBeenCalledTimes(2);
    expect(vi.mocked(sendOpsAlertEmail).mock.calls[0]?.[0]).toMatchObject({
      to: "a@muhrak.test",
      serverErrors: 3,
      routes: [
        { route: "GET /v1/buyer/orders/:id", count: 2 },
        { route: "POST /v1/seller/quotes", count: 1 },
      ],
      failedJobs: [{ queue: "ai", name: "identify", count: 2 }],
    });
    // Different keys per admin, so each admin gets theirs.
    const keys = vi.mocked(sendOpsAlertEmail).mock.calls.map(([input]) => input.dedupeKey);
    expect(new Set(keys).size).toBe(2);

    vi.mocked(countFailedJobs).mockResolvedValue([]);
    await checkOpsAlerts(new Date(later.getTime() + OPS_ALERT_MS));
    expect(sendOpsAlertEmail).toHaveBeenCalledTimes(2);
  });

  it("does not alert about its own failed alert emails (no loop when email is down)", async () => {
    vi.mocked(countFailedJobs).mockResolvedValue([{ queue: "email", name: "ops-alert", count: 2 }]);
    await checkOpsAlerts(later);
    expect(sendOpsAlertEmail).not.toHaveBeenCalled();
  });
});

describe("ops-alert email", () => {
  it("lists counts and routes, escaped, with no error text", () => {
    const email = renderEmail({
      template: "ops-alert",
      to: "a@muhrak.test",
      data: {
        fullName: "Admin A",
        period: "7 Dec 2026, 14:00 and 7 Dec 2026, 14:15",
        serverErrors: 1,
        routes: [{ route: "GET /v1/<script>", count: 1 }],
        failedJobs: [{ queue: "email", name: "verify-email", count: 1 }],
      },
    });
    expect(email.subject).toBe("Muhrak alert: 1 server error, 1 failed background job");
    expect(email.text).toContain("- GET /v1/<script>: 1");
    expect(email.html).toContain("GET /v1/&lt;script&gt;");
    expect(email.html).not.toContain("<script>");
  });
});
