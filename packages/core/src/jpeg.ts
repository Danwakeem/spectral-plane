// Takes the metadata out of a JPEG (T-0136). A picture on a public page must not tell the world where it was taken.
// Production showed that Cloudflare Images, asked through the Workers binding (which has no `metadata` option), hands
// back a JPEG that still holds the photo's GPS values, so the strip is ours and runs on whatever a shrinker returns.
// Pure: no dependency, no I/O, never throws.

const SOI = 0xd8;
const SOS = 0xda;
const EOI = 0xd9;

/** The APPn markers a picture needs to be drawn: JFIF (0), the ICC colour profile (2) and Adobe's colour transform (14). */
const KEPT_APP = new Set([0xe0, 0xe2, 0xee]);
const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0, 0]; // "Exif\0\0"

/**
 * The Orientation (0x0112, IFD0) of the first Exif segment's payload when it is 2 to 8, else null. Every read is
 * bounded by the segment. 1 is "as stored", the same as no tag, so it is not kept.
 */
function orientationOf(bytes: Uint8Array, start: number, end: number): number | null {
  if (end - start < 6 + 8 || !EXIF_HEADER.every((b, i) => bytes[start + i] === b)) return null;
  const tiff = start + 6;
  const little = bytes[tiff] === 0x49 && bytes[tiff + 1] === 0x49;
  if (!little && !(bytes[tiff] === 0x4d && bytes[tiff + 1] === 0x4d)) return null;
  const u16 = (at: number) => (little ? bytes[at]! | (bytes[at + 1]! << 8) : (bytes[at]! << 8) | bytes[at + 1]!);
  const u32 = (at: number) => (little ? (u16(at) | (u16(at + 2) << 16)) >>> 0 : ((u16(at) << 16) | u16(at + 2)) >>> 0);
  if (u16(tiff + 2) !== 42) return null;
  const ifd = tiff + u32(tiff + 4);
  if (ifd < tiff || ifd + 2 > end) return null;
  const count = u16(ifd);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > end) return null;
    if (u16(entry) === 0x0112) {
      // Type SHORT (3), one value, held in the entry itself.
      if (u16(entry + 2) !== 3 || u32(entry + 4) !== 1) return null;
      const value = u16(entry + 8);
      return value >= 2 && value <= 8 ? value : null;
    }
  }
  return null;
}

/** One Exif segment that holds the Orientation and nothing else. */
function orientationSegment(value: number): number[] {
  return [
    0xff, 0xe1, 0x00, 0x22, ...EXIF_HEADER,
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // big-endian TIFF, IFD0 at 8
    0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, value, 0x00, 0x00, // one entry: Orientation
    0x00, 0x00, 0x00, 0x00, // no next IFD
  ];
}

/**
 * The JPEG without Exif, XMP, IPTC, comments and every other APPn it does not need, or the input itself when it is
 * not a JPEG this can walk (wrong start, a segment that runs past the end, no start of scan). Kept: APP0, APP2,
 * APP14, every non-APPn segment, and everything from the start of scan on, byte for byte. If the Exif held an
 * Orientation of 2 to 8, one minimal Exif segment with only that tag is written, so the picture is drawn the same
 * way round; nothing else of Exif survives.
 */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  try {
    return strip(bytes) ?? bytes;
  } catch {
    return bytes;
  }
}

function strip(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== SOI) return null;
  const kept: Array<[number, number]> = [];
  let orientation: number | null = null;
  let seenExif = false;
  let dropped = false;
  let pos = 2;
  while (true) {
    // Markers may be preceded by fill bytes (0xFF).
    while (pos < bytes.length && bytes[pos] === 0xff && bytes[pos + 1] === 0xff) pos++;
    if (pos + 4 > bytes.length || bytes[pos] !== 0xff) return null;
    const marker = bytes[pos + 1]!;
    // Before the scan, no marker but a segment's has a place here: end of image, restart and TEM have no length.
    if (marker === EOI || marker === 0x00 || marker === 0x01 || marker === SOI || (marker >= 0xd0 && marker <= 0xd7)) return null;
    const length = (bytes[pos + 2]! << 8) | bytes[pos + 3]!;
    const end = pos + 2 + length;
    if (length < 2 || end > bytes.length) return null;
    if (marker === SOS) {
      if (!dropped && orientation === null) return null; // nothing to take out
      const rest = bytes.subarray(pos);
      const exif = orientation === null ? [] : orientationSegment(orientation);
      // The orientation segment goes after JFIF when that comes first, else straight after the start of image.
      const at = kept.length > 0 && bytes[kept[0]![0] + 1] === 0xe0 ? 1 : 0;
      const parts: Uint8Array[] = [Uint8Array.of(0xff, SOI)];
      kept.forEach(([from, to], i) => {
        if (i === at && exif.length) parts.push(Uint8Array.from(exif));
        parts.push(bytes.subarray(from, to));
      });
      if (kept.length <= at && exif.length) parts.push(Uint8Array.from(exif));
      parts.push(rest);
      const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let offset = 0;
      for (const p of parts) {
        out.set(p, offset);
        offset += p.length;
      }
      return out;
    }
    const isApp = marker >= 0xe0 && marker <= 0xef;
    if (marker === 0xe1 && !seenExif && orientation === null) {
      const value = orientationOf(bytes, pos + 4, end);
      if (value !== null) orientation = value;
      seenExif = true;
    }
    if ((isApp && !KEPT_APP.has(marker)) || marker === 0xfe) dropped = true;
    else kept.push([pos, end]);
    pos = end;
  }
}
