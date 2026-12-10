import { z } from "zod";
import { omanGovernorateSchema, omanMobileSchema, wilayatsOf } from "./oman";

/**
 * A buyer's saved delivery addresses (Account page, 10 Dec 2026): up to 3
 * per buyer, in Oman (the only market for now), one of them the default.
 * The order confirm page lets the buyer pick one; the order keeps its own
 * copy, so changing or removing an address never changes a placed order.
 */
export const ADDRESS_LIMIT = 3;

/** Plain single-line text: no control characters. */
const line = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .regex(/^[^\p{Cc}]*$/u, "Use plain text only");

const optionalLine = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[^\p{Cc}]*$/u, "Use plain text only")
    .nullish()
    .transform((value) => (value ? value : null));

export const addressInputSchema = z
  .object({
    /** A short name for the address, e.g. "Home" or "Workshop". */
    label: optionalLine(30),
    recipientName: line(2, 80),
    phone: omanMobileSchema,
    governorate: omanGovernorateSchema,
    wilayat: line(2, 60),
    /** Area or village, e.g. "Al Khoud 6". */
    area: line(2, 80),
    /** Way or street, e.g. "Way 3021". */
    way: optionalLine(60),
    /** House or building number or name, flat if any. */
    building: line(1, 60),
    /** A landmark or instructions for the courier. */
    landmark: optionalLine(300),
  })
  .refine((value) => wilayatsOf(value.governorate).includes(value.wilayat), { path: ["wilayat"], message: "Choose a wilayat in this governorate" });
export type AddressInput = z.infer<typeof addressInputSchema>;

export const addressSchema = z.object({
  id: z.string().uuid(),
  label: z.string().nullable(),
  recipientName: z.string(),
  phone: z.string(),
  governorate: omanGovernorateSchema,
  wilayat: z.string(),
  area: z.string(),
  way: z.string().nullable(),
  building: z.string(),
  landmark: z.string().nullable(),
  isDefault: z.boolean(),
  /** The buyer verified this mobile by SMS code (10 Dec 2026). */
  phoneVerified: z.boolean(),
  updatedAt: z.string(),
});
export type Address = z.infer<typeof addressSchema>;

/** GET /v1/auth/account/addresses: the default first, then oldest first. */
export const addressListResponseSchema = z.object({
  items: z.array(addressSchema),
  limit: z.number().int(),
  /** True when an address's mobile must be verified by SMS code before it can be saved or used for an order. */
  verificationRequired: z.boolean(),
});
export type AddressListResponse = z.infer<typeof addressListResponseSchema>;

export const addressResponseSchema = z.object({ address: addressSchema });
export type AddressResponse = z.infer<typeof addressResponseSchema>;

export const addressParamsSchema = z.object({ id: z.string().uuid() });

/** Error code when a buyer already has the most addresses allowed. */
export const ADDRESS_LIMIT_REACHED = "address_limit_reached";

// ---------------------------------------------------------------- mobile verification by SMS code (10 Dec 2026)

/** POST /v1/auth/account/phone/send-code */
export const phoneSendCodeSchema = z.object({ phone: omanMobileSchema });
export type PhoneSendCodeInput = z.infer<typeof phoneSendCodeSchema>;

/** POST /v1/auth/account/phone/check-code */
export const phoneCheckCodeSchema = z.object({
  phone: omanMobileSchema,
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code"),
});
export type PhoneCheckCodeInput = z.infer<typeof phoneCheckCodeSchema>;

/** "sent": a code is on its way; "verified": this number was already verified (nothing sent). */
export const phoneSendCodeResponseSchema = z.object({
  status: z.enum(["sent", "verified"]),
  /** Seconds before another code can be sent to this number. */
  resendAfterSeconds: z.number().int(),
});
export type PhoneSendCodeResponse = z.infer<typeof phoneSendCodeResponseSchema>;

export const phoneCheckCodeResponseSchema = z.object({ phone: z.string(), verified: z.literal(true) });
export type PhoneCheckCodeResponse = z.infer<typeof phoneCheckCodeResponseSchema>;

/** Error codes of the verification flow. */
export const PHONE_NOT_VERIFIED = "phone_not_verified";
export const PHONE_CODE_INCORRECT = "phone_code_incorrect";
export const PHONE_CODE_EXPIRED = "phone_code_expired";
export const PHONE_VERIFICATION_OFF = "phone_verification_off";
export const SMS_UNAVAILABLE = "sms_unavailable";
