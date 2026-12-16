// Takes the metadata out of a PNG (T-0137). Same reason as the JPEG strip (jpeg.ts): a picture on a public page must
// not carry its location, its author's text or a time stamp. Pure: no dependency, no I/O, never throws.

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** What is needed to draw the picture (and to draw an animated one): everything else (eXIf, tEXt, zTXt, iTXt, tIME, unknown) goes. */
const KEPT = new Set(["IHDR", "PLTE", "tRNS", "IDAT", "IEND", "iCCP", "sRGB", "gAMA", "cHRM", "sBIT", "pHYs", "acTL", "fcTL", "fdAT"]);

/**
 * The PNG with only the chunks listed above, each byte for byte (its CRC is copied, not recomputed), ending at IEND:
 * nothing after it survives. Bytes that are not a walkable PNG (wrong signature, a chunk that runs past the end, no
 * IEND) come back as the same array, and so does a PNG with nothing to remove. Never throws.
 */
export function stripPngMetadata(bytes: Uint8Array): Uint8Array {
  try {
    return strip(bytes) ?? bytes;
  } catch {
    return bytes;
  }
}

function strip(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < SIGNATURE.length + 12 || !SIGNATURE.every((b, i) => bytes[i] === b)) return null;
  const parts: Uint8Array[] = [bytes.subarray(0, SIGNATURE.length)];
  let changed = false;
  let pos = SIGNATURE.length;
  while (pos + 12 <= bytes.length) {
    // Length (4, big-endian), type (4), data, CRC (4). A length is read as unsigned and checked against the buffer.
    const length = ((bytes[pos]! << 24) | (bytes[pos + 1]! << 16) | (bytes[pos + 2]! << 8) | bytes[pos + 3]!) >>> 0;
    const end = pos + 12 + length;
    if (end > bytes.length) return null;
    const type = String.fromCharCode(bytes[pos + 4]!, bytes[pos + 5]!, bytes[pos + 6]!, bytes[pos + 7]!);
    if (KEPT.has(type)) parts.push(bytes.subarray(pos, end));
    else changed = true;
    pos = end;
    if (type === "IEND") {
      if (pos < bytes.length) changed = true; // bytes after the end
      if (!changed) return null;
      const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let offset = 0;
      for (const p of parts) {
        out.set(p, offset);
        offset += p.length;
      }
      return out;
    }
  }
  return null; // no IEND
}
