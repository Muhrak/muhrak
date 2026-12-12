/**
 * Shared rules for what buyers type into request forms (12 Dec 2026,
 * developer request: "Deliver to" took numbers; close every loophole of
 * this kind). Used by the quote request and the Garage post, on the server
 * (the schemas) and in the forms (the same functions), so both say the same.
 */

/**
 * Phone numbers, emails and links. Buyers and sellers deal through Muhrak,
 * and request text must not carry anyone's contact details.
 * International numbers (+968 / 00968 …), Gulf mobile numbers (8 digits, or
 * 05x xxx xxxx), emails and web or chat links.
 */
const CONTACT_PATTERNS = [
  /[^\s@]+@[^\s@]+\.[a-z]{2,}/i,
  /(?:https?:\/\/|www\.|wa\.me|t\.me)/i,
  /(?:\+|\b00)\s?\d(?:[\s-]?\d){7,}/,
  /\b0?5\d(?:[\s-]?\d){7}\b/,
  /\b[3-9]\d{3}[\s-]?\d{4}\b/,
];

export function hasContactDetails(text: string): boolean {
  return CONTACT_PATTERNS.some((pattern) => pattern.test(text));
}

export const NO_CONTACT_MESSAGE = "Leave out phone numbers, emails and links. The seller replies to you in Muhrak Messages.";

/** Letters in any script (Arabic too), with their accents. */
function letterCount(text: string): number {
  return text.match(/\p{L}/gu)?.length ?? 0;
}

/** At least `min` letters: a part name or machine is words, not only numbers or symbols. */
export function hasLetters(text: string, min: number): boolean {
  return letterCount(text) >= min;
}

/**
 * The shortest wilayat names in Oman have three letters (Sur, Adam, Liwa),
 * so a place name needs at least three.
 */
export const PLACE_NAME_MIN_LETTERS = 3;
export const PLACE_NAME_MESSAGE = `Enter a city or town in letters, e.g. Muscat (at least ${PLACE_NAME_MIN_LETTERS} letters, no numbers)`;

/**
 * A city or town: letters (any script), spaces, and the marks used in place
 * names (. ' ’ -), starting with a letter. No digits, no symbols, at least
 * three letters, and not one letter repeated ("aaaa").
 */
export function isPlaceName(text: string): boolean {
  const value = text.trim();
  if (!/^\p{L}[\p{L}\p{M} .'’-]*$/u.test(value)) return false;
  if (letterCount(value) < PLACE_NAME_MIN_LETTERS) return false;
  const letters = value.toLowerCase().replace(/[^\p{L}]/gu, "");
  return new Set(letters).size > 1;
}

/**
 * A part number: Latin letters and digits with the separators makers use
 * (space . / - _ # ( )), starting with a letter or digit.
 */
export const PART_NUMBER_MESSAGE = "Use letters, numbers and - / . only";
export function isPartNumber(text: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9 .\/_#()-]*$/.test(text.trim());
}
