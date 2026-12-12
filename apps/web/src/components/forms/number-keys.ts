import type { KeyboardEvent, WheelEvent } from "react";

/**
 * Keyboard guards for number fields (12 Dec 2026, developer request: close
 * the form loopholes). The schemas still check every value; these only stop
 * keys a field can never use, so the mistake is not made in the first place.
 */

/** Whole numbers (quantity, days): the browser's number field also takes e, +, - and a decimal point. */
export function wholeNumberKeys(event: KeyboardEvent<HTMLInputElement>) {
  if (["e", "E", "+", "-", ".", ","].includes(event.key)) event.preventDefault();
}

/** Amounts in OMR ("120.500"): digits and one decimal point; editing and navigation keys pass. */
export function amountKeys(event: KeyboardEvent<HTMLInputElement>) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.key.length > 1) return;
  if (/\d/.test(event.key)) return;
  if (event.key === "." && !event.currentTarget.value.includes(".")) return;
  event.preventDefault();
}

/** A number field must not change when the page is scrolled over it. */
export function blurOnWheel(event: WheelEvent<HTMLInputElement>) {
  event.currentTarget.blur();
}
