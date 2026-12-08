import { describe, expect, it } from "vitest";
import { fitmentLabel, parseYearRange, productInputSchema, unitSuffix } from "./catalog";
import { productSpecRows, type PublicProductDetail } from "./storefront";

const valid = {
  name: "Fuel filter",
  categoryId: "44444444-4444-4444-8444-444444444444",
  partNumbers: ["FF5052"],
  brand: "Fleetguard",
  partSource: "aftermarket",
  condition: "new",
  sku: null,
  price: "5.250",
  unit: "box",
  unitsPerPack: 12,
  minOrderQuantity: 1,
  stockQuantity: null,
  availability: "in_stock",
  leadTimeDays: null,
  warrantyMonths: null,
  originCountry: null,
  weightGrams: null,
  dimensionsMm: null,
  description: null,
  fitments: [],
  photoUploadIds: [],
};

describe("productInputSchema (8 Dec 2026 fields)", () => {
  it("accepts a full product and refuses bad values", () => {
    expect(productInputSchema.safeParse(valid).success).toBe(true);
    const bad = (patch: Record<string, unknown>) => productInputSchema.safeParse({ ...valid, ...patch }).success;
    expect(bad({ partSource: null })).toBe(false);
    expect(bad({ partSource: "fake" })).toBe(false);
    expect(bad({ name: "x".repeat(121) })).toBe(false);
    expect(bad({ minOrderQuantity: 0 })).toBe(false);
    expect(bad({ unitsPerPack: 0 })).toBe(false);
    expect(bad({ unit: "piece", unitsPerPack: 12 })).toBe(false);
    expect(bad({ availability: "on_order", leadTimeDays: 91 })).toBe(false);
    expect(bad({ availability: "on_order", leadTimeDays: null })).toBe(false);
    expect(bad({ availability: "on_request", leadTimeDays: 5 })).toBe(false);
    expect(bad({ availability: "on_request" })).toBe(true);
    expect(bad({ warrantyMonths: 7 })).toBe(false);
    expect(bad({ warrantyMonths: 0 })).toBe(true);
    expect(bad({ originCountry: "XX" })).toBe(false);
    expect(bad({ originCountry: "DE" })).toBe(true);
    expect(bad({ weightGrams: 0 })).toBe(false);
    expect(bad({ dimensionsMm: { length: 10, width: 0, height: 5 } })).toBe(false);
    expect(bad({ sku: "a".repeat(61) })).toBe(false);
    expect(bad({ fitments: [{ make: "Volvo", model: "", yearFrom: null, yearTo: null }] })).toBe(false);
    expect(bad({ fitments: [{ make: "Volvo", model: "EC210", yearFrom: 2022, yearTo: 2018 }] })).toBe(false);
    expect(bad({ fitments: [{ make: "Volvo", model: "EC210", yearFrom: 2018, yearTo: 2022 }] })).toBe(true);
  });

  it("reads and shows model years", () => {
    expect(parseYearRange("2021")).toEqual({ yearFrom: 2021, yearTo: null });
    expect(parseYearRange("2018 - 2022")).toEqual({ yearFrom: 2018, yearTo: 2022 });
    expect(parseYearRange("")).toEqual({ yearFrom: null, yearTo: null });
    expect(parseYearRange("22")).toBeUndefined();
    expect(parseYearRange("2022-2018")).toBeUndefined();
    expect(fitmentLabel({ make: "Volvo", model: "EC210", yearFrom: 2018, yearTo: 2022 })).toBe("Volvo EC210 2018–2022");
  });

  it("shows the price unit as buyers read it", () => {
    expect(unitSuffix("piece", 1)).toBe("");
    expect(unitSuffix("box", 12)).toBe(" / box of 12");
    expect(unitSuffix("pair", 1)).toBe(" / pair");
  });
});

describe("productSpecRows", () => {
  const detail: PublicProductDetail = {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    name: "Fuel filter",
    partNumbers: ["FF5052"],
    brand: null,
    partSource: "other",
    categoryName: "Filters",
    condition: "new",
    price: null,
    unit: "piece",
    unitsPerPack: 1,
    minOrderQuantity: 1,
    stockQuantity: null,
    availability: "in_stock",
    leadTimeDays: null,
    warrantyMonths: null,
    originCountry: null,
    weightGrams: null,
    dimensionsMm: null,
    description: null,
    fitments: [],
    photoUrls: [],
    isNew: false,
  };

  it("hides empty rows: no dashes, no blank values", () => {
    const rows = productSpecRows(detail);
    expect(rows.map((row) => row.key)).toEqual(["partNumber", "category", "condition", "unit"]);
    expect(rows.every((row) => row.value.trim() !== "" && row.value !== "-")).toBe(true);
  });

  it("shows every filled row in order, with readable values", () => {
    const rows = productSpecRows({
      ...detail,
      brand: "Fleetguard",
      partNumbers: ["FF5052", "1R-0751"],
      partSource: "genuine",
      unit: "box",
      unitsPerPack: 12,
      fitments: ["Volvo EC210 2018–2022"],
      warrantyMonths: 6,
      originCountry: "DE",
      weightGrams: 350,
      dimensionsMm: { length: 300, width: 200, height: 105 },
    });
    expect(Object.fromEntries(rows.map((row) => [row.key, row.value]))).toEqual({
      brand: "Fleetguard",
      partNumber: "FF5052",
      otherPartNumbers: "1R-0751",
      category: "Filters",
      partType: "Genuine (OEM)",
      condition: "New",
      fits: "Volvo EC210 2018–2022",
      unit: "Box of 12",
      warranty: "6 months",
      origin: "Germany",
      weight: "0.35 kg",
      dimensions: "30 × 20 × 10.5 cm",
    });
  });
});
