import { env } from "../../config/env";
import { fakeSmsProvider } from "./providers/fake-sms";
import { twilioVerifyProvider } from "./providers/twilio-verify";

/**
 * Sends and checks a one-time SMS code for a mobile number (10 Dec 2026),
 * behind a small interface so the service can be swapped or faked in tests.
 * The provider makes, sends, expires and checks the code; Muhrak never sees
 * or stores it.
 */
export interface SmsVerificationProvider {
  readonly name: string;
  /** Send a new code by SMS to `phone` ("+968…"). */
  send(phone: string): Promise<void>;
  /** True when `code` is the current code for `phone` (the code is then used up). */
  check(phone: string, code: string): Promise<boolean>;
}

/**
 * A provider call that failed. `kind`:
 * - "invalid_number": the number cannot receive SMS (or is not allowed);
 * - "too_many": the provider's own sending limit for this number;
 * - "no_code": no code is waiting (expired, used, or too many wrong tries);
 * - "unavailable": anything else (network, timeout, server error, config).
 */
export class SmsProviderError extends Error {
  constructor(
    message: string,
    readonly kind: "invalid_number" | "too_many" | "no_code" | "unavailable",
  ) {
    super(message);
    this.name = "SmsProviderError";
  }
}

let override: SmsVerificationProvider | null | undefined;

/** The configured provider, or null when verification is off (SMS_PROVIDER=none). */
export function smsProvider(): SmsVerificationProvider | null {
  if (override !== undefined) return override;
  if (env.SMS_PROVIDER === "twilio") return twilioVerifyProvider;
  if (env.SMS_PROVIDER === "fake") return fakeSmsProvider;
  return null;
}

/** Tests only: use this provider (null = off; undefined = back to the configured one). */
export function setSmsProviderForTests(provider: SmsVerificationProvider | null | undefined): void {
  override = provider;
}
