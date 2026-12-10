import type { PhoneSendCodeResponse, Role } from "../../schemas";
import { PHONE_CODE_EXPIRED, PHONE_CODE_INCORRECT, PHONE_VERIFICATION_OFF, SMS_UNAVAILABLE } from "../../schemas";
import { env } from "../../config/env";
import { AppError, badRequest, forbidden, notFound } from "../../shared/errors";
import { logger } from "../../shared/logger";
import { tooManyRequests } from "../../shared/rate-limit";
import * as repo from "./auth.repository";
import { smsProvider, SmsProviderError } from "./sms-provider";

/**
 * Mobile number verification by SMS code (developer request, 10 Dec 2026):
 * a buyer verifies the mobile of a delivery address before the address can
 * be saved. The provider (Twilio Verify) makes, sends and checks the code;
 * Muhrak stores only which numbers each buyer verified, and one row per
 * code sent, for the limits below (counted in the database, so they hold
 * across restarts and are checked under a lock on the buyer's row).
 *
 * Sending is done in the request, not as a background job: the buyer waits
 * on the screen for "code sent" or a clear error (bad number, too many),
 * and the provider call is short (10 s timeout).
 */
export const PHONE_LIMITS = {
  /** Seconds between two codes to the same number (from anyone). */
  resendSeconds: 60,
  /** Codes per number per day (from anyone: stops SMS-bombing one person from many accounts). */
  perPhonePerDay: 5,
  /** Codes per buyer per day (any numbers). */
  perUserPerDay: 10,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Masked for logs: "+968 91•• ••67". Never the full number, never a code. */
function masked(phone: string): string {
  return phone.length > 8 ? `${phone.slice(0, 6)}••••${phone.slice(-2)}` : "••••";
}

function monthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** True when mobile numbers must be verified (a provider is configured). */
export function phoneVerificationRequired(): boolean {
  return smsProvider() !== null;
}

function requireProvider() {
  const provider = smsProvider();
  if (!provider) throw new AppError(409, PHONE_VERIFICATION_OFF, "Mobile verification is not switched on yet.");
  return provider;
}

/** Send a code to `phone` ("+968…", already validated). A number this buyer already verified is not sent again. */
export async function sendPhoneCode(userId: string, role: Role, phone: string, now = new Date()): Promise<PhoneSendCodeResponse> {
  if (role !== "buyer") throw forbidden();
  const provider = requireProvider();
  const user = await repo.findUserById(userId);
  if (!user || user.role !== "buyer") throw notFound("User not found");
  if (await repo.isPhoneVerified(userId, phone)) return { status: "verified", resendAfterSeconds: 0 };

  const sendId = await repo.withBuyerAddressLock(userId, async (tx) => {
    const recent = await repo.recentSends(tx, userId, phone, new Date(now.getTime() - DAY_MS), monthStart(now));
    if (recent.lastToPhone) {
      const waitMs = recent.lastToPhone.getTime() + PHONE_LIMITS.resendSeconds * 1000 - now.getTime();
      if (waitMs > 0) throw tooManyRequests(waitMs, "A code was just sent to this number. Please wait a moment before asking for another.");
    }
    if (recent.phoneToday >= PHONE_LIMITS.perPhonePerDay) throw tooManyRequests(DAY_MS, "Too many codes were sent to this number today. Please try again tomorrow.");
    if (recent.userToday >= PHONE_LIMITS.perUserPerDay) throw tooManyRequests(DAY_MS, "You asked for too many codes today. Please try again tomorrow.");
    if (recent.month >= env.SMS_MONTHLY_CAP) {
      logger.error({ cap: env.SMS_MONTHLY_CAP }, "SMS monthly cap reached: mobile verification paused until next month");
      throw new AppError(503, SMS_UNAVAILABLE, "Mobile verification is paused for now. Please try again later.");
    }
    return repo.insertPhoneSend(tx, { userId, phone, provider: provider.name, at: now });
  });

  try {
    await provider.send(phone);
  } catch (error) {
    await repo.setPhoneSendOutcome(sendId, "failed");
    logger.warn({ userId, phone: masked(phone), kind: (error as SmsProviderError).kind }, "Verification code not sent");
    throw sendError(error);
  }
  await repo.setPhoneSendOutcome(sendId, "sent");
  logger.info({ userId, phone: masked(phone) }, "Verification code sent");
  return { status: "sent", resendAfterSeconds: PHONE_LIMITS.resendSeconds };
}

/** Check the code typed by the buyer; a right code marks the number verified for this buyer. */
export async function checkPhoneCode(userId: string, role: Role, phone: string, code: string, now = new Date()): Promise<void> {
  if (role !== "buyer") throw forbidden();
  const provider = requireProvider();
  if (await repo.isPhoneVerified(userId, phone)) return;
  let approved: boolean;
  try {
    approved = await provider.check(phone, code);
  } catch (error) {
    if (error instanceof SmsProviderError && error.kind === "no_code") {
      throw new AppError(400, PHONE_CODE_EXPIRED, "This code has expired or was tried too many times. Send a new code.");
    }
    throw sendError(error);
  }
  if (!approved) throw new AppError(400, PHONE_CODE_INCORRECT, "That code is not right. Check the SMS and try again.");
  await repo.markPhoneVerified(userId, phone, now);
  logger.info({ userId, phone: masked(phone) }, "Mobile number verified");
}

function sendError(error: unknown): AppError {
  if (error instanceof SmsProviderError) {
    if (error.kind === "invalid_number") return badRequest("This number cannot receive SMS codes. Check it, or use another mobile number.");
    if (error.kind === "too_many") return tooManyRequests(10 * 60 * 1000, "Too many codes for this number. Please wait a few minutes.");
  }
  if (!(error instanceof SmsProviderError)) logger.error({ err: error }, "Unexpected error from the SMS provider");
  return new AppError(503, SMS_UNAVAILABLE, "We could not send or check the code right now. Please try again in a minute.");
}
