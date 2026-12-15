// A profile picture from a provider (R-0017 §3, T-0102): which addresses the service will fetch one from, and what bytes it will
// keep. The one place these rules are written; no platform type here (AP-009). The bytes are untrusted: the type and the size of
// the picture come from the bytes themselves, never from a header or a file name.
import { imageAddress } from "./image-address";
import type { ImageType } from "./store";

/** The most bytes a provider picture may be (a 96 px picture is a few KB). */
export const MAX_PROFILE_PICTURE_BYTES = 16_384;
/** The most pixels a side may be. We ask for 96. */
export const MAX_PROFILE_PICTURE_SIDE = 256;
/** The size asked of the provider, in pixels. */
const ASKED_SIDE = 96;

export type PictureProvider = "github" | "google";

/**
 * The closed list: GitHub's avatars come from exactly `avatars.githubusercontent.com`, Google's from one label under
 * `googleusercontent.com` (`lh3`, `lh4` …). No other host is ever fetched, for either provider, and an address may not come from
 * the other provider's host.
 */
function hostIsTheProviders(provider: PictureProvider, host: string): boolean {
  return provider === "github" ? host === "avatars.githubusercontent.com" : /^[a-z0-9-]{1,30}\.googleusercontent\.com$/.test(host);
}

/** The address as a URL if it may be fetched for this provider (https, no port, no credentials, a host on the closed list), else null. Nothing is changed. */
export function pictureHostAllowed(provider: PictureProvider, text: unknown): URL | null {
  const url = imageAddress(text);
  return url !== null && hostIsTheProviders(provider, url.hostname.toLowerCase()) ? url : null;
}

/** The address of the picture at 96 px, if the address the provider gave may be fetched at all: GitHub's `s=96`, Google's `=s96-c`. */
export function sizedPictureAddress(provider: PictureProvider, text: unknown): URL | null {
  const url = pictureHostAllowed(provider, text);
  if (url === null) return null;
  url.hash = "";
  if (provider === "github") {
    url.searchParams.set("s", String(ASKED_SIDE));
  } else {
    // Google's address ends in a size suffix after an equals sign (`=s96-c`, `=w96-h96`); ours replaces it, or adds one.
    url.pathname = `${url.pathname.replace(/=[A-Za-z0-9-]*$/, "")}=s${ASKED_SIDE}-c`;
    url.search = "";
  }
  return pictureHostAllowed(provider, url.href);
}

export type PictureCheck = { ok: true; type: ImageType; width: number; height: number } | { ok: false; reason: "too_large" | "not_allowed"; words: string };

const refuse = (words: string, reason: "too_large" | "not_allowed" = "not_allowed"): PictureCheck => ({ ok: false, reason, words });
const startsWith = (bytes: Uint8Array, start: number[]) => start.every((b, i) => bytes[i] === b);
const ascii = (bytes: Uint8Array, at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));
const u32 = (bytes: Uint8Array, at: number) => ((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) >>> 0;
const u16 = (bytes: Uint8Array, at: number) => (bytes[at]! << 8) | bytes[at + 1]!;

/** What a picture the provider sent is, from its bytes only: the type, its size in pixels, whether it is animated. Refused with words. */
export function checkProfilePicture(bytes: Uint8Array): PictureCheck {
  if (bytes.byteLength > MAX_PROFILE_PICTURE_BYTES) {
    return refuse(`the picture is over ${MAX_PROFILE_PICTURE_BYTES / 1024} KB, the most we keep, so it was not used`, "too_large");
  }
  const png = startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const jpeg = startsWith(bytes, [0xff, 0xd8, 0xff]);
  if (!png && !jpeg) {
    const head = ascii(bytes, 0, 256).trimStart().toLowerCase();
    const kind = head.startsWith("<svg") || head.startsWith("<?xml") ? "an SVG" : head.startsWith("gif8") ? "a GIF" : head.startsWith("<") ? "a web page" : "not a PNG or a JPEG";
    return refuse(`the picture is ${kind}; only a PNG or a JPEG is used (the type is read from the file itself), so it was not used`);
  }
  const size = png ? pngSize(bytes) : jpegSize(bytes);
  if (typeof size === "string") return refuse(size);
  const [width, height] = size;
  if (width < 1 || height < 1) return refuse("the picture has no size, so it was not used");
  if (width > MAX_PROFILE_PICTURE_SIDE || height > MAX_PROFILE_PICTURE_SIDE) {
    return refuse(`the picture is ${width} by ${height} pixels, and the most a side may be is ${MAX_PROFILE_PICTURE_SIDE}, so it was not used`, "too_large");
  }
  return { ok: true, type: png ? "image/png" : "image/jpeg", width, height };
}

/** The width and height from the PNG's first chunk, or why it is refused. A PNG with an animation chunk (APNG) is refused. */
function pngSize(bytes: Uint8Array): [number, number] | string {
  if (bytes.byteLength < 33 || u32(bytes, 8) !== 13 || ascii(bytes, 12, 4) !== "IHDR") return "the PNG is damaged, so it was not used";
  const size: [number, number] = [u32(bytes, 16), u32(bytes, 20)];
  // Walk the chunks: an animated PNG says so with an `acTL` chunk before its image data.
  let at = 8;
  while (at + 8 <= bytes.byteLength) {
    const type = ascii(bytes, at + 4, 4);
    if (type === "acTL") return "the picture is an animated PNG, so it was not used";
    if (type === "IDAT" || type === "IEND") break;
    at += 12 + u32(bytes, at);
  }
  return size;
}

/** The width and height from the JPEG's first frame header, or why it is refused. */
function jpegSize(bytes: Uint8Array): [number, number] | string {
  let at = 2;
  while (at + 4 <= bytes.byteLength) {
    if (bytes[at] !== 0xff) return "the JPEG is damaged, so it was not used";
    const marker = bytes[at + 1]!;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // A frame header (SOF0 to SOF15 except the three that are not frames) holds the size: precision, height, width.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return at + 9 <= bytes.byteLength ? [u16(bytes, at + 7), u16(bytes, at + 5)] : "the JPEG is damaged, so it was not used";
    }
    // Markers with no length, then the start of the image data (the frame header has not come: damaged).
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      if (marker === 0xd9) break;
      at += 2;
      continue;
    }
    if (marker === 0xda) break;
    at += 2 + u16(bytes, at + 2);
  }
  return "the JPEG is damaged, so it was not used";
}
