import { z } from "zod";

/**
 * Oman address and phone rules (10 Dec 2026, developer request: Muhrak works
 * in Oman for now). The 11 governorates and their wilayats, for the buyer's
 * delivery addresses, and the Oman mobile number format (+968, 8 digits,
 * starting with 7 or 9).
 */
export const OMAN_GOVERNORATES = [
  { code: "muscat", name: "Muscat", wilayats: ["Muscat", "Muttrah", "Bawshar", "As Seeb", "Al Amarat", "Qurayyat"] },
  {
    code: "dhofar",
    name: "Dhofar",
    wilayats: ["Salalah", "Taqah", "Mirbat", "Sadah", "Rakhyut", "Dalkut", "Thumrait", "Muqshin", "Shalim and the Hallaniyat Islands", "Al Mazyona"],
  },
  { code: "musandam", name: "Musandam", wilayats: ["Khasab", "Bukha", "Dibba", "Madha"] },
  { code: "al_buraimi", name: "Al Buraimi", wilayats: ["Al Buraimi", "Mahdah", "As Sunaynah"] },
  { code: "ad_dakhiliyah", name: "Ad Dakhiliyah", wilayats: ["Nizwa", "Bahla", "Manah", "Al Hamra", "Adam", "Izki", "Samail", "Bidbid"] },
  { code: "al_batinah_north", name: "Al Batinah North", wilayats: ["Sohar", "Shinas", "Liwa", "Saham", "Al Khaburah", "As Suwayq"] },
  { code: "al_batinah_south", name: "Al Batinah South", wilayats: ["Ar Rustaq", "Al Awabi", "Nakhal", "Wadi Al Maawil", "Barka", "Al Musanaah"] },
  { code: "ash_sharqiyah_north", name: "Ash Sharqiyah North", wilayats: ["Ibra", "Al Mudaybi", "Bidiyah", "Al Qabil", "Wadi Bani Khalid", "Dima Wa At Taiyyin"] },
  { code: "ash_sharqiyah_south", name: "Ash Sharqiyah South", wilayats: ["Sur", "Al Kamil Wal Wafi", "Jalan Bani Bu Hassan", "Jalan Bani Bu Ali", "Masirah"] },
  { code: "ad_dhahirah", name: "Ad Dhahirah", wilayats: ["Ibri", "Yanqul", "Dhank"] },
  { code: "al_wusta", name: "Al Wusta", wilayats: ["Haima", "Duqm", "Mahout", "Al Jazer"] },
] as const;

export const omanGovernorateSchema = z.enum(OMAN_GOVERNORATES.map((item) => item.code) as [OmanGovernorate, ...OmanGovernorate[]]);
export type OmanGovernorate = (typeof OMAN_GOVERNORATES)[number]["code"];

export function governorateName(code: OmanGovernorate): string {
  return OMAN_GOVERNORATES.find((item) => item.code === code)?.name ?? code;
}

export function wilayatsOf(code: OmanGovernorate): readonly string[] {
  return OMAN_GOVERNORATES.find((item) => item.code === code)?.wilayats ?? [];
}

export const OMAN_DIAL_CODE = "+968";

/**
 * An Oman mobile number. Accepts "9123 4567", "+968 9123 4567" or
 * "00968 91234567" (spaces, dashes and brackets ignored); stored as
 * "+96891234567". Mobile numbers have 8 digits and start with 7 or 9.
 */
export const omanMobileSchema = z
  .string()
  .trim()
  .max(24)
  .transform((value) => value.replace(/[\s()-]/g, "").replace(/^(?:\+968|00968)/, ""))
  .pipe(z.string().regex(/^[79]\d{7}$/, "Enter an Oman mobile number: 8 digits starting with 7 or 9"))
  .transform((digits) => `${OMAN_DIAL_CODE}${digits}`);

/** "+96891234567" -> "+968 9123 4567"; anything else unchanged. */
export function formatOmanMobile(value: string): string {
  const match = /^\+968(\d{4})(\d{4})$/.exec(value);
  return match ? `${OMAN_DIAL_CODE} ${match[1]} ${match[2]}` : value;
}

/** The 8 local digits of a stored "+968…" number (for an input with a fixed +968), or "" if it is not one. */
export function omanLocalDigits(value: string | null | undefined): string {
  const match = /^\+968(\d{8})$/.exec((value ?? "").replace(/[\s()-]/g, ""));
  return match?.[1] ?? "";
}
