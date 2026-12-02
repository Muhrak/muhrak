import { z } from "zod";

/**
 * Admin console "Muhrak AI" (2 Dec 2026, Day 15): an on/off switch for
 * photo recognition, and what it costs. Switching asks for the admin's
 * password and a reason and is audited. AI runs only when BOTH the server
 * setting (AI_ENABLED with a key) and this switch are on; while off,
 * buyers and sellers get the manual form and queued photos are not sent.
 * Amounts are the provider's bill in micro US dollars (1 USD = 1,000,000).
 */

export const adminAiStatusSchema = z.object({
  /** The admin switch. */
  switchedOn: z.boolean(),
  /** The server allows AI (AI_ENABLED and a provider key). Only changed on the server. */
  serverReady: z.boolean(),
  /** What buyers and sellers get now. */
  running: z.boolean(),
  /** Why it is not running, in plain words; null when it runs. */
  offReason: z.string().nullable(),
  model: z.string(),
  /** "free": only the test accounts may use it (Google may use free-tier data); "paid": everyone. */
  tier: z.enum(["free", "paid"]),
  monthlyBudgetMicroUsd: z.number().int(),
  spentThisMonthMicroUsd: z.number().int(),
  identificationsToday: z.number().int(),
  identificationsThisMonth: z.number().int(),
  dailyLimitPerUser: z.number().int(),
  /** The latest switch changes, newest first (from the audit log). */
  history: z.array(
    z.object({
      at: z.string(),
      by: z.string(),
      switchedOn: z.boolean(),
      reason: z.string(),
    }),
  ),
});
export type AdminAiStatus = z.infer<typeof adminAiStatusSchema>;

/** Plain text: no control or direction-changing characters. */
function isPlainText(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 32 || (code >= 0x7f && code <= 0x9f)) return false;
    if (code === 0x2028 || code === 0x2029 || (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069)) return false;
  }
  return true;
}

/** POST /v1/admin/ai/switch */
export const adminAiSwitchSchema = z.object({
  switchedOn: z.boolean(),
  reason: z.string().trim().min(3, "Write at least 3 characters").max(300, "Keep it under 300 characters").refine(isPlainText, "Use plain text only"),
  password: z.string().min(1, "Enter your password").max(200),
});
export type AdminAiSwitchInput = z.infer<typeof adminAiSwitchSchema>;
