/**
 * Error alerts (Day 18, 7 Dec 2026; developer choice: email, no outside
 * service). The error handler counts unhandled server errors here, in
 * memory; every OPS_ALERT_MS the worker takes the counts (and the jobs that
 * failed for good) and emails the admins once (worker/ops-alerts.ts).
 *
 * Only the method and the route pattern are kept (ids replaced by ":id"),
 * never the error text, query string, body or user: details stay in the
 * server logs. Counts of one API copy; they are lost on a restart.
 */

/** How often the counts are checked and, if anything happened, emailed. */
export const OPS_ALERT_MS = 15 * 60_000;

/** At most this many different routes are kept (the rest count in the total only). */
const MAX_ROUTES = 20;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const NUMBER = /\/\d+(?=\/|$)/g;

let total = 0;
const routes = new Map<string, number>();

/** "GET /v1/seller/rfqs/:id": no ids, no query string. */
export function routeLabel(method: string, path: string): string {
  const clean = path.split("?")[0]!.replace(UUID, ":id").replace(NUMBER, "/:n").slice(0, 120);
  return `${method.toUpperCase().slice(0, 10)} ${clean}`;
}

export function recordServerError(method: string, path: string): void {
  total += 1;
  const label = routeLabel(method, path);
  if (routes.has(label) || routes.size < MAX_ROUTES) routes.set(label, (routes.get(label) ?? 0) + 1);
}

/** The counts since the last call, most frequent route first; the counters start again from zero. */
export function takeServerErrors(): { total: number; routes: { route: string; count: number }[] } {
  const result = {
    total,
    routes: [...routes].map(([route, count]) => ({ route, count })).sort((a, b) => b.count - a.count),
  };
  total = 0;
  routes.clear();
  return result;
}
