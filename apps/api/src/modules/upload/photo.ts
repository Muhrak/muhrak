import sharp, { type Metadata, type Sharp } from "sharp";
import { SELLER_COVER } from "../../schemas";

/**
 * Product photos are public, so the API never publishes the uploaded bytes.
 * Each photo is decoded and re-encoded from its pixels:
 * - all metadata is dropped (EXIF with GPS location, camera serial, XMP,
 *   ICC comments; sharp keeps none unless asked);
 * - the rotation from EXIF is applied first, so the photo still looks right;
 * - the size is capped (1600 px for viewing, 480 px thumbnail), WebP output;
 * - a crafted file cannot survive: only decoded pixels are written back.
 * Decompression bombs are refused before decoding (pixel limit).
 */

const MAX_INPUT_PIXELS = 50_000_000; // ~50 MP: any real phone photo, not a bomb
const LARGE_PX = 1600;
const THUMB_PX = 480;

/** The file is not a usable photo. `userMessage` is safe to show. */
export class PhotoRejected extends Error {
  constructor(
    reason: string,
    public readonly userMessage: string,
  ) {
    super(reason);
    this.name = "PhotoRejected";
  }
}

export async function processProductPhoto(input: Uint8Array): Promise<{ large: Uint8Array; thumb: Uint8Array }> {
  let image: Sharp;
  let meta: Metadata;
  try {
    image = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", animated: false });
    meta = await image.metadata();
  } catch (error) {
    throw new PhotoRejected(`decode failed: ${(error as Error).message.slice(0, 120)}`, "This photo could not be read. Please choose another one.");
  }
  if (!meta.width || !meta.height) {
    throw new PhotoRejected("no dimensions", "This photo could not be read. Please choose another one.");
  }
  if (meta.width < 200 || meta.height < 200) {
    throw new PhotoRejected(`too small ${meta.width}x${meta.height}`, "This photo is too small. Use one at least 200 × 200 pixels.");
  }

  try {
    const oriented = image.rotate(); // apply EXIF orientation, then forget it
    const [large, thumb] = await Promise.all([
      oriented
        .clone()
        .resize({ width: LARGE_PX, height: LARGE_PX, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer(),
      oriented
        .clone()
        .resize({ width: THUMB_PX, height: THUMB_PX, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 78 })
        .toBuffer(),
    ]);
    return { large: new Uint8Array(large), thumb: new Uint8Array(thumb) };
  } catch (error) {
    throw new PhotoRejected(`encode failed: ${(error as Error).message.slice(0, 120)}`, "This photo could not be processed. Please choose another one.");
  }
}

/**
 * A store cover photo (6 Dec 2026): it must already have the directory
 * card's 3:2 shape (the web app frames it) and be large enough not to look
 * blurry; then it is re-encoded like product photos and resized to exactly
 * SELLER_COVER width × height. Rotation from EXIF is applied before the
 * shape is checked, so a portrait phone photo is judged as it looks.
 */
export async function processCover(input: Uint8Array): Promise<Uint8Array> {
  const unreadable = "This photo could not be read. Please choose another one.";
  let image: Sharp;
  let meta: Metadata;
  try {
    image = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", animated: false });
    meta = await image.metadata();
  } catch (error) {
    throw new PhotoRejected(`decode failed: ${(error as Error).message.slice(0, 120)}`, unreadable);
  }
  if (!meta.width || !meta.height) throw new PhotoRejected("no dimensions", unreadable);
  // EXIF orientations 5-8 turn the picture a quarter: width and height swap.
  const turned = (meta.orientation ?? 1) >= 5;
  const width = turned ? meta.height : meta.width;
  const height = turned ? meta.width : meta.height;
  const target = SELLER_COVER.width / SELLER_COVER.height;
  if (Math.abs(width / height - target) / target > SELLER_COVER.ratioTolerance) {
    throw new PhotoRejected(`shape ${width}x${height}`, "The cover photo must be landscape in a 3:2 shape, like the store card. Frame it again and upload.");
  }
  if (width < SELLER_COVER.minWidth || height < SELLER_COVER.minHeight) {
    throw new PhotoRejected(
      `too small ${width}x${height}`,
      `This cover photo is too small. Use one at least ${SELLER_COVER.minWidth} × ${SELLER_COVER.minHeight} pixels.`,
    );
  }
  try {
    const out = await image
      .rotate()
      .resize({ width: SELLER_COVER.width, height: SELLER_COVER.height, fit: "cover", position: "centre" })
      .flatten({ background: "#ffffff" })
      .webp({ quality: 82 })
      .toBuffer();
    return new Uint8Array(out);
  } catch (error) {
    throw new PhotoRejected(`encode failed: ${(error as Error).message.slice(0, 120)}`, "This photo could not be processed. Please choose another one.");
  }
}

const LOGO_PX = 512;
/** The logo fills this much of the square; the rest is an even margin in its own background colour. */
const LOGO_INNER_PX = 440;

/**
 * A seller logo shown on public store pages: decoded and re-encoded like
 * product photos (metadata dropped, rotation applied), WebP with
 * transparency kept. Any shape or size is fitted automatically (developer
 * request, 7 Dec 2026): the empty border around the logo is trimmed, then
 * the logo is centred on a 512 × 512 square filled with its own background
 * colour (the top-left pixel; transparent stays transparent), so a wide or
 * tall logo fills the square tiles with no bands. A small logo is enlarged.
 */
export async function processLogo(input: Uint8Array): Promise<Uint8Array> {
  let image: Sharp;
  let meta: Metadata;
  try {
    image = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", animated: false });
    meta = await image.metadata();
  } catch (error) {
    throw new PhotoRejected(`decode failed: ${(error as Error).message.slice(0, 120)}`, "This logo could not be read. Please choose another file.");
  }
  if (!meta.width || !meta.height || meta.width < 32 || meta.height < 32) {
    throw new PhotoRejected(`too small ${meta.width}x${meta.height}`, "This logo is too small. Use one at least 32 × 32 pixels.");
  }
  try {
    const upright = await image.rotate().ensureAlpha().png().toBuffer();
    // Trim the plain border (same colour as the top-left pixel). A logo that is all one colour cannot be trimmed: keep it.
    let trimmed = upright;
    try {
      const cut = await sharp(upright).trim({ threshold: 12 }).png().toBuffer({ resolveWithObject: true });
      if (cut.info.width >= 8 && cut.info.height >= 8) trimmed = cut.data;
    } catch {
      trimmed = upright;
    }
    const corner = await sharp(upright).extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer();
    const background = { r: corner[0] ?? 255, g: corner[1] ?? 255, b: corner[2] ?? 255, alpha: (corner[3] ?? 255) / 255 };
    const fitted = await sharp(trimmed).resize({ width: LOGO_INNER_PX, height: LOGO_INNER_PX, fit: "inside" }).png().toBuffer({ resolveWithObject: true });
    const left = Math.floor((LOGO_PX - fitted.info.width) / 2);
    const top = Math.floor((LOGO_PX - fitted.info.height) / 2);
    const out = await sharp(fitted.data)
      .extend({ left, right: LOGO_PX - fitted.info.width - left, top, bottom: LOGO_PX - fitted.info.height - top, background })
      .webp({ quality: 90, alphaQuality: 100 })
      .toBuffer();
    return new Uint8Array(out);
  } catch (error) {
    throw new PhotoRejected(`encode failed: ${(error as Error).message.slice(0, 120)}`, "This logo could not be processed. Please choose another file.");
  }
}
