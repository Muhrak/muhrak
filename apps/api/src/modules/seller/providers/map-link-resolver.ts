import { isGoogleMapsUrl } from "../../../schemas";

/**
 * Follows a Google Maps share short link (maps.app.goo.gl) to the full link
 * that carries the coordinates (8 Dec 2026). Plain fetch, no package.
 *
 * Safety (the link comes from a seller): only https Google Maps addresses are
 * requested, every redirect is checked before it is followed (so a link can
 * never make the API call another server), at most a few hops, a short
 * timeout, and no page body is read.
 */

export interface MapLinkResolver {
  /** The full Google Maps link a short link leads to, or null if it does not lead to one. */
  resolve(shortUrl: string): Promise<string | null>;
}

const MAX_HOPS = 4;
const TIMEOUT_MS = 5_000;

export function createMapLinkResolver(fetchImpl: typeof fetch = fetch): MapLinkResolver {
  return {
    async resolve(shortUrl) {
      let current = shortUrl;
      for (let hop = 0; hop < MAX_HOPS; hop++) {
        if (!isGoogleMapsUrl(current)) return null;
        const response = await fetchImpl(current, {
          method: "GET",
          redirect: "manual",
          signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: { "user-agent": "Mozilla/5.0 (compatible; Muhrak map link reader)" },
        });
        // Never read the page itself.
        await response.body?.cancel().catch(() => undefined);
        if (response.status < 300 || response.status >= 400) {
          // Not a redirect: a full link already, or a dead one.
          return hop === 0 ? null : current;
        }
        const location = response.headers.get("location");
        if (!location) return null;
        let next: string;
        try {
          next = new URL(location, current).toString();
        } catch {
          return null;
        }
        // Stop at the first full Google Maps link; refuse anything off Google.
        if (!isGoogleMapsUrl(next)) return null;
        const host = new URL(next).hostname;
        if (host !== "maps.app.goo.gl" && host !== "goo.gl") return next;
        current = next;
      }
      return null;
    },
  };
}
