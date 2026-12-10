import { z } from "zod";
import { deliveryAddressInputSchema } from "./order";
import { gccCountrySchema } from "./seller";

/**
 * A buyer's saved delivery address (Account page, 10 Dec 2026): the same
 * fields as the address on an order, plus the city and country it is in.
 * One per buyer. The order confirm page fills its form from it; the order
 * still keeps its own copy, so changing this never changes a past order.
 */
export const savedAddressInputSchema = deliveryAddressInputSchema.extend({
  city: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[^\p{Cc}]*$/u, "Use plain text only"),
  country: gccCountrySchema,
});
export type SavedAddressInput = z.infer<typeof savedAddressInputSchema>;

export const savedAddressSchema = z.object({
  recipientName: z.string(),
  phone: z.string(),
  addressLine: z.string(),
  notes: z.string().nullable(),
  city: z.string(),
  country: gccCountrySchema,
  updatedAt: z.string(),
});
export type SavedAddress = z.infer<typeof savedAddressSchema>;

/** GET and PUT /v1/auth/account/address: null when none is saved. */
export const savedAddressResponseSchema = z.object({ address: savedAddressSchema.nullable() });
export type SavedAddressResponse = z.infer<typeof savedAddressResponseSchema>;
