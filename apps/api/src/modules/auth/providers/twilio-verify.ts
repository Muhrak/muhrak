import { env } from "../../../config/env";
import { logger } from "../../../shared/logger";
import { SmsProviderError, type SmsVerificationProvider } from "../sms-provider";

/**
 * Twilio Verify over its REST API with plain fetch (no SDK), SMS channel
 * only (developer decision, 10 Dec 2026). Authenticated with a restricted
 * API key (Basic auth: key SID and secret), never the account Auth Token.
 * Twilio makes the code, sends it, expires it (10 minutes) and counts wrong
 * tries (5); see https://www.twilio.com/docs/verify/api.
 */
const BASE = "https://verify.twilio.com/v2/Services";
const TIMEOUT_MS = 10_000;

/** Twilio error codes we turn into a clear message (anything else: unavailable). */
const INVALID_NUMBER = new Set([60200, 60205, 60410, 60605, 21211, 21408, 21610, 21614]);
const TOO_MANY = new Set([60203, 60212, 20429]);

async function call(path: "Verifications" | "VerificationCheck", form: Record<string, string>): Promise<{ status?: string }> {
  const { TWILIO_API_KEY_SID: keySid, TWILIO_API_KEY_SECRET: secret, TWILIO_VERIFY_SERVICE_SID: serviceSid } = env;
  if (!keySid || !secret || !serviceSid) throw new SmsProviderError("Twilio is not configured", "unavailable");
  let response: Response;
  try {
    response = await fetch(`${BASE}/${serviceSid}/${path}`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${keySid}:${secret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(form),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    logger.warn({ err: (err as Error).name }, "Twilio Verify request failed");
    throw new SmsProviderError("Twilio Verify could not be reached", "unavailable");
  }
  const body = (await response.json().catch(() => ({}))) as { status?: string; code?: number; message?: string };
  if (response.ok) return body;
  // Never log the phone number in full or any code; Twilio's error code and status are enough.
  logger.warn({ httpStatus: response.status, twilioCode: body.code, path }, "Twilio Verify refused the request");
  if (path === "VerificationCheck" && (response.status === 404 || body.code === 20404 || body.code === 60202)) {
    throw new SmsProviderError("No code is waiting for this number", "no_code");
  }
  if (body.code !== undefined && INVALID_NUMBER.has(body.code)) throw new SmsProviderError("This number cannot receive the code", "invalid_number");
  if (response.status === 429 || (body.code !== undefined && TOO_MANY.has(body.code))) throw new SmsProviderError("Too many codes for this number", "too_many");
  throw new SmsProviderError("Twilio Verify failed", "unavailable");
}

export const twilioVerifyProvider: SmsVerificationProvider = {
  name: "twilio",
  async send(phone) {
    await call("Verifications", { To: phone, Channel: "sms" });
  },
  async check(phone, code) {
    const result = await call("VerificationCheck", { To: phone, Code: code });
    return result.status === "approved";
  },
};
