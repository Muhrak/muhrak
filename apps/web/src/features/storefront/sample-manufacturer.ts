import type { PublicProductCard, PublicProductResponse, PublicSeller, SellerCard, SellerProductsResponse } from "@/schemas";

/**
 * SAMPLE MANUFACTURER, UI ONLY (developer request, 7 Dec 2026): one made-up
 * manufacturer with three products (three photos each), so the
 * Manufacturers listing, store page and product pages can be judged before
 * real manufacturers join. It is NOT an account and NOT in the API or the
 * database: the storefront hooks answer from this file for SAMPLE_ID only,
 * it never appears in part search or Muhrak AI, and its "Send inquiry" is
 * switched off. Photos: the developer's own part photos (refs/ai-test-images),
 * resized and stripped of metadata, in public/sample/manufacturer.
 * Remove this file, those photos and their uses before production (main).
 */

export const SAMPLE_ID = "5a3b1e00-0000-4000-8000-000000000001";

export function isSampleSeller(id: string): boolean {
  return id === SAMPLE_ID;
}

const photo = (name: string) => `/sample/manufacturer/${name}.webp`;

const CATEGORIES = {
  electrical: { id: "5a3b1e00-0000-4000-8000-0000000000c1", name: "Electrical" },
  fasteners: { id: "5a3b1e00-0000-4000-8000-0000000000c2", name: "Fasteners" },
  structural: { id: "5a3b1e00-0000-4000-8000-0000000000c3", name: "Structural parts" },
} as const;

const NAME = "Sample Manufacturer Co.";

interface SampleProduct {
  card: PublicProductCard;
  detail: PublicProductResponse["product"];
  categoryId: string;
}

function product(input: {
  id: string;
  name: string;
  partNumber: string;
  category: { id: string; name: string };
  unit: PublicProductCard["unit"];
  leadTimeDays: number;
  photos: string[];
  brand: string;
  fitments: string[];
  description: string;
}): SampleProduct {
  const photoUrls = input.photos.map(photo);
  return {
    categoryId: input.category.id,
    card: {
      id: input.id,
      name: input.name,
      partNumber: input.partNumber,
      categoryName: input.category.name,
      condition: "new",
      // Manufacturers talk prices in chat (bulk): no list price.
      price: null,
      unit: input.unit,
      fitment: input.fitments[0] ?? null,
      stockQuantity: null,
      availability: "on_order",
      leadTimeDays: input.leadTimeDays,
      photoUrl: photoUrls[0] ?? null,
      isNew: true,
    },
    detail: {
      id: input.id,
      name: input.name,
      partNumbers: [input.partNumber],
      brand: input.brand,
      partSource: "aftermarket",
      categoryName: input.category.name,
      condition: "new",
      price: null,
      unit: input.unit,
      stockQuantity: null,
      availability: "on_order",
      leadTimeDays: input.leadTimeDays,
      description: input.description,
      fitments: input.fitments,
      photoUrls,
      isNew: true,
    },
  };
}

const PRODUCTS: SampleProduct[] = [
  product({
    id: "5a3b1e00-0000-4000-8000-0000000000a1",
    name: "Heavy duty alternator 24V 80A",
    partNumber: "SM-ALT-2480",
    category: CATEGORIES.electrical,
    unit: "piece",
    leadTimeDays: 14,
    photos: ["alternator-1", "alternator-2", "alternator-3"],
    brand: "Sample",
    fitments: ["Excavators and loaders, 24V systems", "Generator sets"],
    description:
      "Sample product. A 24V, 80A alternator built for site machines that run long shifts in heat and dust. Sealed bearings, poly-V pulley, tested before dispatch. Made to order in batches; ask about bulk prices and lead times.",
  }),
  product({
    id: "5a3b1e00-0000-4000-8000-0000000000a2",
    name: "Track shoe bolts and nuts, grade 12.9",
    partNumber: "SM-TB-1290",
    category: CATEGORIES.fasteners,
    unit: "box",
    leadTimeDays: 7,
    photos: ["bolts-1", "bolts-2", "bolts-3"],
    brand: "Sample",
    fitments: ["Crawler excavators and dozers", "Track chains, most sizes"],
    description:
      "Sample product. High-tensile track shoe bolts with matching nuts, heat treated and black finished. Sold by the box; sizes and thread pitches made to your drawing for orders of 500 pieces or more.",
  }),
  product({
    id: "5a3b1e00-0000-4000-8000-0000000000a3",
    name: "Fabricated crusher frame and side plates",
    partNumber: "SM-FAB-CR01",
    category: CATEGORIES.structural,
    unit: "set",
    leadTimeDays: 30,
    photos: ["frame-1", "frame-2", "frame-3"],
    brand: "Sample",
    fitments: ["Jaw and impact crushers", "Made to drawing"],
    description:
      "Sample product. Welded steel frames, side plates and brackets for crushers and screens, cut and fabricated to your drawing or a worn original. Primed and painted. Visit the workshop or meet us to agree the specification.",
  }),
];

const VERIFIED_AT = "2026-12-01T08:00:00.000Z";

export const SAMPLE_CARD: SellerCard = {
  id: SAMPLE_ID,
  companyName: NAME,
  city: "Sohar",
  countryName: "Oman",
  logoUrl: null,
  productCount: PRODUCTS.length,
  mainCategory: CATEGORIES.electrical.name,
  coverPhotoUrl: photo("cover"),
  summary: "",
  isNew: true,
  isManufacturer: true,
};

export const SAMPLE_SELLER: PublicSeller = {
  id: SAMPLE_ID,
  companyName: NAME,
  about:
    "This is a sample manufacturer, shown so the page can be reviewed. We make alternators, high-tensile fasteners and fabricated steel parts for heavy equipment in our workshop in Sohar. Message us about bulk orders, parts made to drawing, or to arrange a visit.",
  city: "Sohar",
  countryName: "Oman",
  brands: ["Sample"],
  logoUrl: null,
  verifiedSince: VERIFIED_AT,
  memberSince: "2026-11-25T08:00:00.000Z",
  productCount: PRODUCTS.length,
  categories: Object.values(CATEGORIES).map((category) => ({ ...category, count: 1 })),
  isManufacturer: true,
};

export function sampleProducts(query: { category?: string; page: number }, pageSize: number): SellerProductsResponse {
  const items = PRODUCTS.filter((item) => !query.category || item.categoryId === query.category).map((item) => item.card);
  const start = (query.page - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), total: items.length, page: query.page, pageSize };
}

/** One sample product with the sample manufacturer, or null (an unknown id is a 404 like any missing product). */
export function sampleProduct(productId: string): PublicProductResponse | null {
  const found = PRODUCTS.find((item) => item.card.id === productId);
  return found
    ? {
        product: found.detail,
        seller: { id: SAMPLE_ID, companyName: NAME, city: "Sohar", countryName: "Oman", logoUrl: null, isManufacturer: true },
      }
    : null;
}
