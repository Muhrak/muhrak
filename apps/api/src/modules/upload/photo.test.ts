import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { PhotoRejected, processCover, processProductPhoto } from "./photo";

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
