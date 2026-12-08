import { describe, expect, it, vi } from "vitest";
import { isGoogleMapsUrl, sellerProfileInputSchema } from "../../schemas";
import { isShortMapLink, pinFromMapUrl } from "./map-link";
import { createMapLinkResolver } from "./providers/map-link-resolver";

describe("isGoogleMapsUrl", () => {
  it("accepts Google Maps share and page links", () => {
    for (const url of [
      "https://maps.app.goo.gl/AbCdEf123",
      "https://goo.gl/maps/AbCdEf123",
      "https://www.google.com/maps/place/DQC/@23.58,58.38,17z",
      "https://google.com/maps?q=23.58,58.38",
      "https://maps.google.com/?q=23.58,58.38",
      "https://www.google.com.om/maps/place/x",
      "https://www.google.co.uk/maps/@51.5,-0.1,12z",
    ]) {
      expect(isGoogleMapsUrl(url), url).toBe(true);
    }
  });

  it("refuses other sites, look-alikes, non-map Google pages and tricks", () => {
    for (const url of [
      "javascript:alert(1)",
      "http://maps.app.goo.gl/AbC",
      "https://maps.app.goo.gl/",
      "https://goo.gl/AbCdEf",
      "https://www.google.com/search?q=maps",
      "https://www.google.com.evil.com/maps",
      "https://evilgoogle.com/maps",
      "https://www.google.com@evil.com/maps",
      "https://user:pw@www.google.com/maps",
      "https://www.google.com:8443/maps",
      "https://consent.google.com/maps",
      "not a url",
    ]) {
      expect(isGoogleMapsUrl(url), url).toBe(false);
    }
  });

  it("is what the profile form accepts (empty is none, http becomes https)", () => {
    const base = { companyName: "Najd Equipment", country: "OM", city: "Muscat", phone: "+968 9123 4567", vatRegistered: false };
    expect(sellerProfileInputSchema.parse(base).mapUrl).toBeNull();
    expect(sellerProfileInputSchema.parse({ ...base, mapUrl: " " }).mapUrl).toBeNull();
    expect(sellerProfileInputSchema.parse({ ...base, mapUrl: "http://maps.app.goo.gl/AbC" }).mapUrl).toBe("https://maps.app.goo.gl/AbC");
    expect(sellerProfileInputSchema.safeParse({ ...base, mapUrl: "https://evil.example/maps" }).success).toBe(false);
    expect(sellerProfileInputSchema.safeParse({ ...base, mapUrl: `https://maps.app.goo.gl/${"a".repeat(500)}` }).success).toBe(false);
  });
});

describe("pinFromMapUrl", () => {
  it("prefers the place pin over the view centre", () => {
    expect(pinFromMapUrl("https://www.google.com/maps/place/DQC/@23.50,58.30,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d23.5881234!4d58.3829876")).toEqual({
      lat: 23.588123,
      lng: 58.382988,
    });
  });

  it("reads dropped pins, typed coordinates and the view centre", () => {
    expect(pinFromMapUrl("https://maps.google.com/?q=23.58,58.38")).toEqual({ lat: 23.58, lng: 58.38 });
    expect(pinFromMapUrl("https://www.google.com/maps/search/23.58,+58.38?entry=tts")).toEqual({ lat: 23.58, lng: 58.38 });
    expect(pinFromMapUrl("https://www.google.com/maps/@-33.86,151.2,15z")).toEqual({ lat: -33.86, lng: 151.2 });
  });

  it("finds nothing in links without coordinates, out-of-range values or other sites", () => {
    expect(pinFromMapUrl("https://maps.app.goo.gl/AbCdEf123")).toBeNull();
    expect(pinFromMapUrl("https://www.google.com/maps/place/Al+Khuwair")).toBeNull();
    expect(pinFromMapUrl("https://maps.google.com/?q=123.5,58.38")).toBeNull();
    expect(pinFromMapUrl("https://maps.google.com/?q=0,0")).toBeNull();
    expect(pinFromMapUrl("https://evil.example/maps/@23.58,58.38,15z")).toBeNull();
    expect(isShortMapLink("https://maps.app.goo.gl/AbC")).toBe(true);
    expect(isShortMapLink("https://www.google.com/maps")).toBe(false);
  });
});

describe("map link resolver", () => {
  const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });

  it("follows the short link to the full Google Maps link without reading pages", async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => redirect("https://www.google.com/maps/place/DQC/@23.58,58.38,17z"));
    const resolver = createMapLinkResolver(fetchImpl as unknown as typeof fetch);
    await expect(resolver.resolve("https://maps.app.goo.gl/AbC")).resolves.toBe("https://www.google.com/maps/place/DQC/@23.58,58.38,17z");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]![1]).toMatchObject({ redirect: "manual" });
  });

  it("never follows a redirect off Google, and never calls a non-Google address", async () => {
    const fetchImpl = vi.fn(async () => redirect("http://169.254.169.254/latest/meta-data"));
    const resolver = createMapLinkResolver(fetchImpl as unknown as typeof fetch);
    await expect(resolver.resolve("https://maps.app.goo.gl/AbC")).resolves.toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await expect(resolver.resolve("https://evil.example/x")).resolves.toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("gives up after a few hops of short links", async () => {
    const fetchImpl = vi.fn(async () => redirect("https://maps.app.goo.gl/again"));
    const resolver = createMapLinkResolver(fetchImpl as unknown as typeof fetch);
    await expect(resolver.resolve("https://maps.app.goo.gl/AbC")).resolves.toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });
});
