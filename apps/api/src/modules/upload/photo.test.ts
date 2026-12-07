import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { PhotoRejected, processCover, processLogo, processProductPhoto } from "./photo";

async function pixelOf(image: Uint8Array, x: number, y: number): Promise<number[]> {
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * 4;
  return Array.from(data.subarray(i, i + 3));
}

/** A real JPEG carrying EXIF with a GPS position, a camera model and a "rotate 90°" orientation. */
async function phonePhoto(width = 3000, height = 2000): Promise<Uint8Array> {
  const buffer = await sharp({ create: { width, height, channels: 3, background: { r: 200, g: 120, b: 40 } } })
    .jpeg({ quality: 90 })
    .withMetadata({ orientation: 6 })
    .withExif({
      IFD0: { Make: "PhoneMaker", Model: "Secret Phone 15" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "23/1 35/1 0/1", GPSLongitudeRef: "E", GPSLongitude: "58/1 24/1 0/1" },
    })
    .toBuffer();
  return new Uint8Array(buffer);
}

describe("processProductPhoto", () => {
  it("the test photo really carries GPS and camera data", async () => {
    const meta = await sharp(await phonePhoto()).metadata();
    expect(meta.exif).toBeDefined();
    expect(meta.exif?.toString("latin1")).toContain("Secret Phone 15");
  });

  it("drops every bit of metadata, applies the rotation, resizes and outputs WebP", async () => {
    const { large, thumb } = await processProductPhoto(await phonePhoto());
    for (const output of [large, thumb]) {
      const meta = await sharp(output).metadata();
      expect(meta.format).toBe("webp");
      expect(meta.exif).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      expect(meta.iptc).toBeUndefined();
      expect(meta.orientation).toBeUndefined();
      expect(Buffer.from(output).toString("latin1")).not.toContain("Secret Phone");
    }
    // Orientation 6 = rotate 90°: the 3000 × 2000 photo becomes portrait, capped at 1600 px.
    const largeMeta = await sharp(large).metadata();
    expect([largeMeta.width, largeMeta.height]).toEqual([1067, 1600]);
    const thumbMeta = await sharp(thumb).metadata();
    expect(Math.max(thumbMeta.width ?? 0, thumbMeta.height ?? 0)).toBe(480);
  });

  it("does not enlarge a small photo", async () => {
    const { large } = await processProductPhoto(await phonePhoto(800, 600));
    const meta = await sharp(large).metadata();
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBe(800);
  });

  it("refuses something that is not an image (e.g. a script renamed .jpg)", async () => {
    await expect(processProductPhoto(new TextEncoder().encode("<script>alert(1)</script>"))).rejects.toBeInstanceOf(PhotoRejected);
  });

  it("refuses a tiny image", async () => {
    await expect(processProductPhoto(await phonePhoto(100, 100))).rejects.toBeInstanceOf(PhotoRejected);
  });

  it("refuses a truncated JPEG", async () => {
    const photo = await phonePhoto();
    await expect(processProductPhoto(photo.slice(0, Math.floor(photo.length / 3)))).rejects.toBeInstanceOf(PhotoRejected);
  });
});

/** A plain JPEG without EXIF rotation. */
async function plainPhoto(width: number, height: number): Promise<Uint8Array> {
  return new Uint8Array(await sharp({ create: { width, height, channels: 3, background: { r: 40, g: 90, b: 160 } } }).jpeg().toBuffer());
}

describe("processCover (store cover photo, 3:2)", () => {
  it("re-encodes a framed photo to exactly 1200 × 800 WebP with no metadata", async () => {
    const out = await processCover(await plainPhoto(1500, 1000));
    const meta = await sharp(out).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 1200, 800]);
    expect(meta.exif).toBeUndefined();
  });

  it("allows a pixel of rounding, and enlarges 900 × 600 to the card size", async () => {
    expect((await sharp(await processCover(await plainPhoto(1201, 800))).metadata()).width).toBe(1200);
    expect((await sharp(await processCover(await plainPhoto(900, 600))).metadata()).height).toBe(800);
  });

  it("refuses a photo of another shape (square, portrait, wide banner)", async () => {
    for (const [w, h] of [[1200, 1200], [800, 1200], [2400, 800], [1600, 900]] as const) {
      await expect(processCover(await plainPhoto(w, h))).rejects.toMatchObject({ userMessage: expect.stringContaining("3:2") });
    }
  });

  it("judges the shape after EXIF rotation: a 3000 × 2000 photo turned 90° is portrait", async () => {
    await expect(processCover(await phonePhoto(3000, 2000))).rejects.toBeInstanceOf(PhotoRejected);
  });

  it("refuses a photo too small for the card, and something that is not an image", async () => {
    await expect(processCover(await plainPhoto(600, 400))).rejects.toMatchObject({ userMessage: expect.stringContaining("too small") });
    await expect(processCover(new TextEncoder().encode("<svg onload=alert(1)>"))).rejects.toBeInstanceOf(PhotoRejected);
  });
});

describe("processLogo (fitted to a square, 7 Dec 2026)", () => {
  /** A wide logo: a red bar on a white canvas with a wide white border, like a wordmark saved as a banner. */
  async function wideLogo(): Promise<Uint8Array> {
    const bar = await sharp({ create: { width: 400, height: 120, channels: 3, background: { r: 200, g: 30, b: 40 } } }).png().toBuffer();
    const out = await sharp({ create: { width: 900, height: 400, channels: 3, background: { r: 255, g: 255, b: 255 } } })
      .composite([{ input: bar, left: 250, top: 140 }])
      .png()
      .toBuffer();
    return new Uint8Array(out);
  }

  it("turns a wide logo into a 512 × 512 square, logo centred, filled with its own white background", async () => {
    const out = await processLogo(await wideLogo());
    const meta = await sharp(out).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 512, 512]);
    const { data, info } = await sharp(out).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) => Array.from(data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4));
    // Corners: the logo's white (no grey bands); middle: the red bar, trimmed and enlarged to fill 440 px across.
    expect(pixel(2, 2)[0]).toBeGreaterThan(245);
    expect(pixel(2, 509)[1]).toBeGreaterThan(245);
    expect(pixel(256, 256)[0]).toBeGreaterThan(150);
    expect(pixel(256, 256)[1]).toBeLessThan(80);
    expect(pixel(40, 256)[1]).toBeLessThan(80);
  });

  it("keeps a transparent background transparent and enlarges a small logo", async () => {
    const small = await sharp({ create: { width: 40, height: 40, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: await sharp({ create: { width: 20, height: 10, channels: 4, background: { r: 0, g: 80, b: 200, alpha: 1 } } }).png().toBuffer(), left: 10, top: 15 }])
      .png()
      .toBuffer();
    const out = await processLogo(new Uint8Array(small));
    const { data, info } = await sharp(out).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([512, 512]);
    expect(data[3]).toBe(0);
    const middle = (256 * 512 + 256) * 4;
    expect(data[middle + 3]).toBe(255);
  });

  it("still refuses a tiny file or something that is not an image", async () => {
    await expect(processLogo(new Uint8Array(await sharp({ create: { width: 20, height: 20, channels: 3, background: "#fff" } }).png().toBuffer()))).rejects.toBeInstanceOf(PhotoRejected);
    await expect(processLogo(new TextEncoder().encode("<script>alert(1)</script>"))).rejects.toBeInstanceOf(PhotoRejected);
  });
});

describe("product photo: plain background to white (7 Dec 2026)", () => {
  /** A grey part (a disc) on a plain background of the given colour. */
  async function partOn(background: { r: number; g: number; b: number }, part = { r: 90, g: 90, b: 95 }): Promise<Uint8Array> {
    const disc = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><circle cx="200" cy="200" r="150" fill="rgb(${part.r},${part.g},${part.b})"/></svg>`);
    const out = await sharp({ create: { width: 800, height: 600, channels: 3, background } })
      .composite([{ input: disc, left: 200, top: 100 }])
      .jpeg({ quality: 92 })
      .toBuffer();
    return new Uint8Array(out);
  }

  it("turns a plain red background white and leaves the part as it is", async () => {
    const { large } = await processProductPhoto(await partOn({ r: 200, g: 20, b: 30 }), { whiteBackground: true });
    for (const [x, y] of [[5, 5], [795, 5], [5, 595], [100, 300]] as const) {
      expect(Math.min(...(await pixelOf(large, x, y)))).toBeGreaterThan(245);
    }
    const middle = await pixelOf(large, 400, 300);
    expect(Math.max(...middle)).toBeLessThan(110);
  });

  it("only for product photos: without the option (buyer and chat photos) the background stays", async () => {
    const { large } = await processProductPhoto(await partOn({ r: 200, g: 20, b: 30 }));
    const [r, g] = await pixelOf(large, 5, 5);
    expect(r).toBeGreaterThan(170);
    expect(g).toBeLessThan(60);
  });

  it("leaves a busy background alone (the edge is not one colour)", async () => {
    const stripes = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600">${Array.from({ length: 20 }, (_, i) => `<rect x="${i * 40}" y="0" width="40" height="600" fill="${i % 2 ? "#2050c0" : "#d08020"}"/>`).join("")}</svg>`,
    );
    const busy = new Uint8Array(await sharp(stripes).jpeg().toBuffer());
    const { large } = await processProductPhoto(busy, { whiteBackground: true });
    expect(Math.min(...(await pixelOf(large, 5, 5)))).toBeLessThan(200);
  });

  it("leaves the photo alone when the part has the background's colour (nothing to tell apart)", async () => {
    const same = await partOn({ r: 200, g: 20, b: 30 }, { r: 205, g: 25, b: 35 });
    const { large } = await processProductPhoto(same, { whiteBackground: true });
    const [, g] = await pixelOf(large, 5, 5);
    expect(g).toBeLessThan(60);
  });
});
