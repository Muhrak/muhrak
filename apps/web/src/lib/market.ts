import type { GccCountry } from "@/schemas";

/**
 * Where Muhrak works today (developer decision, 6 Dec 2026): Oman only.
 * The API and database still know all six GCC countries, so adding a
 * country later is a change here and in the copy; this file only decides
 * what the web app offers and says.
 */
export const MARKET_COUNTRIES: readonly GccCountry[] = ["OM"];

/** The country choices for a select: the market, plus a value already saved elsewhere (so an old record still shows). */
export function countryOptions(current?: string | null): GccCountry[] {
  const options = [...MARKET_COUNTRIES];
  if (current && !options.includes(current as GccCountry)) options.push(current as GccCountry);
  return options;
}
