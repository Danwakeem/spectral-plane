// Takes the metadata out of a JPEG (T-0136). A picture on a public page must not tell the world where it was taken.
// Production showed that Cloudflare Images, asked through the Workers binding (which has no `metadata` option), hands
// back a JPEG that still holds the photo's GPS values, so the strip is ours and runs on whatever a shrinker returns.
// T-0137 closes the four ways data could still ride along: bytes after the first image's end marker (a second picture
// with its own GPS), APP2 that is not an ICC profile (MPF, FlashPix), a thumbnail in APP0 (JFIF or JFXX), and an XMP
// APP1 ahead of the Exif hiding the orientation. Pure: no dependency, no I/O, never throws.

const SOI = 0xd8;
const SOS = 0xda;
const EOI = 0xd9;

const ADOBE = 0xee; // APP14: Adobe's colour transform, needed to draw some CMYK and YCCK files
const JFIF = [0x4a, 0x46, 0x49, 0x46, 0]; // "JFIF\0"
const ICC = [0x49, 0x43, 0x43, 0x5f, 0x50, 0x52, 0x4f, 0x46, 0x49, 0x4c, 0x45, 0]; // "ICC_PROFILE\0"
const startsWith = (bytes: Uint8Array, at: number, end: number, head: number[]) =>
  end - at >= head.length && head.every((b, i) => bytes[at + i] === b);
const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0, 0]; // "Exif\0\0"

/**
 * The Orientation (0x0112, IFD0) of an Exif segment's payload when it is 2 to 8, else null. Every read is
 * bounded by the segment. 1 is "as stored", the same as no tag, so it is not kept.
 */
function orientationOf(bytes: Uint8Array, start: number, end: number): number | null {
  if (end - start < 6 + 8 || !startsWith(bytes, start, end, EXIF_HEADER)) return null;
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
 * The JPEG cut down to what is needed to draw its first image, or the input itself when it is not a JPEG this can walk
 * (wrong start, a segment that runs past the end, no end of image, hierarchical files) or has nothing to remove.
 *
 * Kept: APP0 only when JFIF, with its thumbnail taken out (width and height 0, length 16); APP2 only when an ICC
 * profile; APP14 (Adobe); every non-APPn, non-COM segment (tables, frame, restart interval, ...); and every scan, header
 * and entropy-coded data, byte for byte. Dropped: Exif, XMP, IPTC, comments, JFXX, MPF and every other APPn.
 * Everything after the first image's end marker is dropped. The end is found by walking: the scan's entropy-coded
 * data ends at the first FF followed by a byte that is not 00 (a stuffed FF), not D0 to D7 (restart) and not FF (fill);
 * if that marker starts a table or another scan (progressive and multi-scan files) the segment is handled like those
 * before the first scan (APPn and COM dropped, the rest kept) and the walk goes on; EOI ends it. If the Exif of the
 * first image held an Orientation of 2 to 8, one minimal Exif segment with only that tag is written, so the picture is
 * drawn the same way round. Arithmetic-coded files walk the same way (FF 00 stuffing and markers are the same).
 */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  try {
    return strip(bytes) ?? bytes;
  } catch {
    return bytes;
  }
}

/** The position of the next real marker's 0xFF at or after `from` in entropy-coded data, or -1. */
function nextMarker(bytes: Uint8Array, from: number): number {
  let i = from;
  while (i + 1 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < bytes.length && bytes[j] === 0xff) j++; // fill bytes
    if (j >= bytes.length) return -1;
    const b = bytes[j]!;
    if (b === 0x00 || (b >= 0xd0 && b <= 0xd7)) {
      i = j + 1; // a stuffed FF or a restart marker is data
      continue;
    }
    return j - 1;
  }
  return -1;
}

function strip(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== SOI) return null;
  const parts: Uint8Array[] = [Uint8Array.of(0xff, SOI)];
  let orientation: number | null = null;
  let seenExif = false;
  let seenScan = false;
  let changed = false;
  let pos = 2;
  let end = -1; // just after the first image's EOI
  while (end < 0) {
    // Markers may be preceded by fill bytes (0xFF).
    while (pos < bytes.length && bytes[pos] === 0xff && bytes[pos + 1] === 0xff) pos++;
    if (pos + 2 > bytes.length || bytes[pos] !== 0xff) return null;
    const marker = bytes[pos + 1]!;
    if (marker === EOI) {
      if (!seenScan) return null;
      end = pos + 2;
      break;
    }
    // No other marker without a length has a place here (restart, TEM, SOI); hierarchical files are not walked.
    if (marker === 0x00 || marker === 0x01 || marker === SOI || (marker >= 0xd0 && marker <= 0xd7) || marker === 0xde || marker === 0xdf) return null;
    if (pos + 4 > bytes.length) return null;
    const length = (bytes[pos + 2]! << 8) | bytes[pos + 3]!;
    const segEnd = pos + 2 + length;
    if (length < 2 || segEnd > bytes.length) return null;
    if (marker === SOS) {
      const next = nextMarker(bytes, segEnd);
      if (next < 0) return null; // no end marker: leave the picture as it is
      parts.push(bytes.subarray(pos, next));
      seenScan = true;
      pos = next;
      continue;
    }
    const payload = pos + 4;
    if (marker === 0xe1 && !seenScan && !seenExif && startsWith(bytes, payload, segEnd, EXIF_HEADER)) {
      seenExif = true; // the first Exif APP1, not the first APP1: XMP may come first
      orientation = orientationOf(bytes, payload, segEnd);
    }
    if (marker === 0xe0 && startsWith(bytes, payload, segEnd, JFIF) && length >= 16) {
      // JFIF: 5 bytes id, version 2, units 1, density 4, thumbnail width and height 2, then the thumbnail.
      const clean = length === 16 && bytes[payload + 12] === 0 && bytes[payload + 13] === 0;
      if (clean) parts.push(bytes.subarray(pos, segEnd));
      else {
        const seg = Uint8Array.from(bytes.subarray(pos, pos + 18));
        seg[2] = 0;
        seg[3] = 16;
        seg[16] = 0;
        seg[17] = 0;
        parts.push(seg.subarray(0, 18));
        changed = true;
      }
    } else if ((marker === 0xe2 && startsWith(bytes, payload, segEnd, ICC)) || marker === ADOBE) {
      parts.push(bytes.subarray(pos, segEnd));
    } else if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
      changed = true; // dropped
    } else {
      parts.push(bytes.subarray(pos, segEnd));
    }
    pos = segEnd;
  }
  if (end < bytes.length) changed = true; // bytes after the end of the first image
  if (!changed && orientation === null) return null;
  parts.push(Uint8Array.of(0xff, EOI));
  // The orientation segment goes after JFIF when that comes first, else straight after the start of image.
  if (orientation !== null) parts.splice(parts.length > 1 && parts[1]![1] === 0xe0 ? 2 : 1, 0, Uint8Array.from(orientationSegment(orientation)));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}
