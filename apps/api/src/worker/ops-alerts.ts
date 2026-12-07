import { getAdminContacts } from "../modules/auth";
import { sendOpsAlertEmail } from "../modules/notification";
import { countFailedJobs } from "../shared/jobs";
import { logger } from "../shared/logger";
import { OPS_ALERT_MS, takeServerErrors } from "../shared/ops-alerts";

/**
 * Error alerts (Day 18, 7 Dec 2026): every OPS_ALERT_MS, if this API copy
 * had unhandled server errors or a background job failed for good, every
 * admin gets one email with the counts (shared/ops-alerts.ts). Nothing
 * happened: no email.
 *
 * Failed "ops-alert" emails are left out of the count, so a broken email
 * service cannot set off an alert about its own alerts.
 */

let lastCheck = new Date();

const omanTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Muscat",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function period(from: Date, to: Date): string {
  return `${omanTime.format(from)} and ${omanTime.format(to)}`;
}

/** Called by the worker's pass; does nothing until OPS_ALERT_MS has gone by since the last check. */
export async function checkOpsAlerts(now = new Date()): Promise<void> {
  if (now.getTime() - lastCheck.getTime() < OPS_ALERT_MS) return;
  const from = lastCheck;
  lastCheck = now;

  const errors = takeServerErrors();
  const failedJobs = (await countFailedJobs(from, now)).filter((item) => !(item.queue === "email" && item.name === "ops-alert"));
  if (errors.total === 0 && failedJobs.length === 0) return;

  const admins = await getAdminContacts();
  if (admins.length === 0) {
    logger.error({ serverErrors: errors.total, failedJobs }, "Error alert: no admin account to email");
    return;
  }
  const bucket = now.toISOString().slice(0, 16);
  await Promise.all(
    admins.map((admin, index) =>
      sendOpsAlertEmail({
        to: admin.email,
        fullName: admin.fullName,
        period: period(from, now),
        serverErrors: errors.total,
        routes: errors.routes,
        failedJobs,
        dedupeKey: `ops-alert-${bucket}-${index}`,
      }),
    ),
  );
  logger.warn({ serverErrors: errors.total, failedJobs: failedJobs.length }, "Error alert emailed to the admins");
}

/** Tests: start the period again. */
export function resetOpsAlerts(at = new Date()): void {
  lastCheck = at;
}
