import { describe, expect, it } from "vitest";
import { garagePostCreateSchema } from "./garage";
import { quoteCreateSchema } from "./quotation";
import { rfqCreateSchema } from "./rfq";
import { hasLetters, isPartNumber, isPlaceName, OMAN_GOVERNORATES } from "./index";

describe("place names (Deliver to)", () => {
  it("accepts every wilayat of Oman", () => {
    for (const name of OMAN_GOVERNORATES.flatMap((item) => item.wilayats)) {
      expect(isPlaceName(name), name).toBe(true);
    }
  });

  it.each(["Muscat", "Al Khuwair", "Ruwi", "Sur", "Ras Al-Khaimah", "Dhank.", "مسقط", "Shalim and the Hallaniyat Islands"])("accepts %s", (name) => {
    expect(isPlaceName(name)).toBe(true);
  });

  it.each([
    ["numbers", "12345"],
    ["a number in the name", "Muscat 2"],
    ["letters and digits", "Sohar1"],
    ["one letter", "M"],
    ["two letters", "Ab"],
    ["one letter repeated", "aaaa"],
    ["symbols", "@@@"],
    ["starting with a symbol", "-Muscat"],
    ["a phone number", "Muscat 91234567"],
    ["an email", "a@b.com"],
    ["empty", "   "],
  ])("refuses %s", (_name, value) => {
    expect(isPlaceName(value)).toBe(false);
  });
});

describe("part numbers and words", () => {
  it.each(["15-FB-02", "XKAH-00123", "6205 2RS", "1R0750", "320/A7.1", "PN#4471(B)"])("accepts part number %s", (value) => {
    expect(isPartNumber(value)).toBe(true);
  });

  it.each(["<script>", "-123", "ABC;DROP", "123$", "مضخة"])("refuses part number %s", (value) => {
    expect(isPartNumber(value)).toBe(false);
  });

  it("needs letters in a part name or machine", () => {
    expect(hasLetters("12345", 2)).toBe(false);
    expect(hasLetters("!!", 2)).toBe(false);
    expect(hasLetters("Bearing 6205", 2)).toBe(true);
    expect(hasLetters("مضخة", 2)).toBe(true);
  });
});

const rfq = {
  productId: "11111111-1111-4111-8111-111111111111",
  requestKey: "22222222-2222-4222-8222-222222222222",
  partName: "Hydraulic pump",
  partNumber: "15-FB-02",
  fitment: "Kobelco SK380",
  quantity: 1,
  neededBy: "one_week",
  deliveryCountry: "OM",
  deliveryCity: "Muscat",
  note: null,
};

describe("quote request form", () => {
  it("accepts a normal request", () => {
    expect(rfqCreateSchema.safeParse(rfq).success).toBe(true);
  });

  it.each([
    ["a city in numbers", { deliveryCity: "12345" }],
    ["a two-letter city", { deliveryCity: "Ab" }],
    ["a part name of numbers only", { partName: "12345" }],
    ["a phone number in the part name", { partName: "Pump call 91234567" }],
    ["symbols in the part number", { partNumber: "<b>15</b>" }],
    ["a machine of numbers only", { fitment: "380" }],
    ["a link in the machine", { fitment: "see www.example.com" }],
    ["a phone number in the note", { note: "WhatsApp +968 9123 4567" }],
    ["an email in the note", { note: "mail me at a@b.com" }],
    ["a decimal quantity", { quantity: 1.5 }],
  ])("refuses %s", (_name, change) => {
    expect(rfqCreateSchema.safeParse({ ...rfq, ...change }).success).toBe(false);
  });
});

const post = {
  postKey: "33333333-3333-4333-8333-333333333333",
  photoUploadIds: ["44444444-4444-4444-8444-444444444444"],
  caption: "Does anyone have this?",
  partName: "Swing motor seal kit",
  partNumber: "XKAH-00123",
  fitment: "Hyundai R210-9",
  quantity: 2,
  condition: "any",
  neededBy: "one_week",
  deliveryCountry: "OM",
  deliveryCity: "Sohar",
  note: null,
};

describe("garage post form", () => {
  it("accepts a normal post", () => {
    expect(garagePostCreateSchema.safeParse(post).success).toBe(true);
  });

  it.each([
    ["a city in numbers", { deliveryCity: "968" }],
    ["a caption of symbols only", { caption: "???" }],
    ["a part name of numbers only", { partName: "4471" }],
    ["symbols in the part number", { partNumber: "x;y" }],
    ["a machine of numbers only", { fitment: "210" }],
  ])("refuses %s", (_name, change) => {
    expect(garagePostCreateSchema.safeParse({ ...post, ...change }).success).toBe(false);
  });
});

const quote = {
  rfqId: "55555555-5555-4555-8555-555555555555",
  quoteKey: "66666666-6666-4666-8666-666666666666",
  items: [{ partNumber: "OIL-5W30-4L", description: "Engine oil 5W-30 fully synthetic, 4 L", details: null, quantity: 2, unitPrice: "12.500" }],
  shipping: "0",
  deliveryDays: 7,
  validDays: 15,
  terms: null,
  notes: null,
};
const withItem = (change: Record<string, unknown>) => ({ ...quote, items: [{ ...quote.items[0], ...change }] });

describe("quotation form", () => {
  it("accepts a normal quotation", () => {
    expect(quoteCreateSchema.safeParse(quote).success).toBe(true);
    expect(quoteCreateSchema.safeParse(withItem({ partNumber: "007040/B3007040", details: "Set\n270801-00418 SIDE DAMPER-A 4pcs" })).success).toBe(true);
  });

  it.each([
    ["symbols in the part number", withItem({ partNumber: "<b>1</b>" })],
    ["a description of numbers only", withItem({ description: "12345" })],
    ["an email in the description", withItem({ description: "Pump, mail sales@shop.com" })],
    ["a phone number in the details", withItem({ details: "Call 9123 4567" })],
    ["a zero rate", withItem({ unitPrice: "0.000" })],
    ["a rate with letters", withItem({ unitPrice: "12a" })],
    ["a rate with four decimals", withItem({ unitPrice: "1.2345" })],
    ["a negative rate", withItem({ unitPrice: "-5" })],
    ["a decimal quantity", withItem({ quantity: 1.5 })],
    ["a link in the terms", { ...quote, terms: "Pay at https://pay.example.com" }],
    ["a phone number in the notes", { ...quote, notes: "WhatsApp +968 9123 4567" }],
    ["a negative shipping", { ...quote, shipping: "-1" }],
    ["0 days delivery", { ...quote, deliveryDays: 0 }],
    ["31 days valid", { ...quote, validDays: 31 }],
  ])("refuses %s", (_name, value) => {
    expect(quoteCreateSchema.safeParse(value).success).toBe(false);
  });
});
