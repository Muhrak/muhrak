import { isGoogleMapsUrl, type MapPin } from "../../schemas";

/**
 * Reading a pin (latitude, longitude) from a Google Maps link (8 Dec 2026).
 * Pure functions, no network: a full link carries its coordinates; a share
 * short link (maps.app.goo.gl) must first be followed to the full link,
 * which the background job does with `providers/map-link-resolver.ts`.
 */

const NUMBER = String.raw`(-?\d{1,3}(?:\.\d+)?)`;

function pin(lat: number, lng: number): MapPin | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  // 0,0 is in the sea off Africa: a broken link, not a company.
  if (lat === 0 && lng === 0) return null;
  // 6 decimals is about 10 cm: plenty, and stable to compare.
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
}

/** A short share link, which hides its coordinates until it is followed. */
export function isShortMapLink(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === "maps.app.goo.gl" || host === "goo.gl";
  } catch {
    return false;
  }
}

/** The pin in a full Google Maps link, or null if it has none (or is not a Google Maps link). */
export function pinFromMapUrl(value: string): MapPin | null {
  if (!isGoogleMapsUrl(value)) return null;
  const url = new URL(value);
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    path = url.pathname;
  }
  // The place itself ("!3d<lat>!4d<lng>" in the data part): more exact than the view centre.
  const place = new RegExp(String.raw`!3d${NUMBER}!4d${NUMBER}`).exec(path + url.search);
  if (place) return pin(Number(place[1]), Number(place[2]));
  // A dropped pin or typed coordinates: /maps/search/23.58,58.38 or /maps/place/23.58,58.38
  const typed = new RegExp(String.raw`/maps/(?:search|place)/${NUMBER},\s*\+?${NUMBER}(?:/|$)`).exec(path);
  if (typed) return pin(Number(typed[1]), Number(typed[2]));
  for (const key of ["q", "query", "ll", "center", "destination"]) {
    const param = url.searchParams.get(key);
    const match = param ? new RegExp(String.raw`^\s*${NUMBER}\s*,\s*${NUMBER}\s*$`).exec(param) : null;
    if (match) return pin(Number(match[1]), Number(match[2]));
  }
  // The view centre ("@<lat>,<lng>,17z"): last, as it can be off the place.
  const centre = new RegExp(String.raw`@${NUMBER},${NUMBER}(?:,|$)`).exec(path);
  if (centre) return pin(Number(centre[1]), Number(centre[2]));
  return null;
}
