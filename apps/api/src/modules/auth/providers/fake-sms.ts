import type { SmsVerificationProvider } from "../sms-provider";

/**
 * Local runs and tests only (refused in production by config): sends
 * nothing, and the right code is always 000000.
 */
export const FAKE_SMS_CODE = "000000";

export const fakeSmsProvider: SmsVerificationProvider = {
  name: "fake",
  async send() {},
  async check(_phone, code) {
    return code === FAKE_SMS_CODE;
  },
};
