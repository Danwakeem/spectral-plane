// stripJpegMetadata (T-0136), on the two GPS photos the smoke uses and on pictures built from their bytes.
import { stripJpegMetadata } from "@spectral/core";
import big from "../smoke-test/fixtures/photo-with-gps-4000x3000.jpg?inline";
import small from "../smoke-test/fixtures/small-photo-with-gps-800x600.jpg?inline";
import { describe, expect, it } from "vitest";

// The fixtures come in as data: URLs (Vite's `?inline`); workerd has no file system to read them from.
const decode = (url: string) => Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0));
const FIXTURES = ["photo-with-gps-4000x3000.jpg", "small-photo-with-gps-800x600.jpg"] as const;
const fixture = (name: (typeof FIXTURES)[number]) => decode(name === FIXTURES[0] ? big : small);
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
// The latitude's rationals as the fixtures store them (what scripts/smoke looks for).
const GPS_MARKS = ["0000002f000000010000002600000001", "2f000000010000002600000001000000"];
const hasGps = (b: Uint8Array) => GPS_MARKS.some((m) => hex(b).includes(m));

interface Segment { marker: number; start: number; end: number }
/** The segments up to the start of scan, and where the scan starts. */
function walk(b: Uint8Array) {
  const segments: Segment[] = [];
  let pos = 2;
  while (b[pos + 1] !== 0xda) {
    const end = pos + 2 + ((b[pos + 2]! << 8) | b[pos + 3]!);
    segments.push({ marker: b[pos + 1]!, start: pos, end });
    pos = end;
  }
  return { segments, scan: b.subarray(pos) };
}
const frame = (b: Uint8Array) => {
  const s = walk(b).segments.find((x) => x.marker === 0xc0)!;
  return hex(b.subarray(s.start, s.end));
};

/** A photo's bytes with its Exif replaced by `exif` (a whole APP1 segment), or removed. */
function withExif(photo: Uint8Array, exif: number[] | null): Uint8Array {
  const old = walk(photo).segments.find((s) => s.marker === 0xe1)!;
  return Uint8Array.from([...photo.subarray(0, old.start), ...(exif ?? []), ...photo.subarray(old.end)]);
}
/** An Exif segment with an Orientation tag (value `value`) and a GPS pointer, big or little endian. */
function exifWithOrientation(value: number, little: boolean): number[] {
  const u16 = (n: number) => (little ? [n & 255, n >> 8] : [n >> 8, n & 255]);
  const u32 = (n: number) => (little ? [n & 255, (n >> 8) & 255, 0, 0] : [0, 0, n >> 8, n & 255]);
  const tiff = [...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8),
    ...u16(2),
    ...u16(0x0112), ...u16(3), ...u32(1), ...u16(value), 0, 0,
    ...u16(0x8825), ...u16(4), ...u32(1), ...u32(100), // GPS IFD pointer
    ...u32(0)];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  return [0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
}
const exifOf = (b: Uint8Array) => {
  const s = walk(b).segments.filter((x) => x.marker === 0xe1);
  return s.map((x) => hex(b.subarray(x.start, x.end)));
};

describe.each(FIXTURES)("stripJpegMetadata of %s", (name) => {
  const photo = fixture(name);

  it("takes the GPS out and leaves the picture as it was: same frame, same scan bytes, JFIF and tables kept", () => {
    expect(hasGps(photo)).toBe(true);
    const out = stripJpegMetadata(photo);
    expect(hasGps(out)).toBe(false);
    expect(out.byteLength).toBeLessThan(photo.byteLength);
    expect(frame(out)).toBe(frame(photo));
    expect(walk(out).scan).toEqual(walk(photo).scan);
    const markers = (b: Uint8Array) => walk(b).segments.map((s) => s.marker);
    expect(markers(out)).toEqual(markers(photo).filter((m) => m !== 0xe1));
    expect(exifOf(out)).toEqual([]);
  });

  it.each([[6, false], [8, true], [2, false]] as const)("keeps orientation %i (%s little-endian) and no other Exif tag", (value, little) => {
    const input = withExif(photo, exifWithOrientation(value, little));
    expect(hex(input)).toContain(little ? "25880400" : "88250004"); // the GPS pointer is there to be dropped
    const out = stripJpegMetadata(input);
    expect(exifOf(out)).toEqual([hex(Uint8Array.from([
      0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8,
      0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, value, 0, 0, 0, 0, 0, 0,
    ]))]);
    // After JFIF; the frame and scan are as they were.
    expect(walk(out).segments.map((s) => s.marker).slice(0, 2)).toEqual([0xe0, 0xe1]);
    expect(frame(out)).toBe(frame(photo));
    expect(walk(out).scan).toEqual(walk(photo).scan);
  });

  it("writes no Exif when the orientation is 1, absent, or not a short", () => {
    for (const exif of [exifWithOrientation(1, false), exifWithOrientation(9, true)]) {
      expect(exifOf(stripJpegMetadata(withExif(photo, exif)))).toEqual([]);
    }
    expect(exifOf(stripJpegMetadata(withExif(photo, null)))).toEqual([]); // no Exif in
  });

  it("drops XMP, IPTC and comments, and keeps the colour profile and Adobe segments", () => {
    const segment = (marker: number, text: string) => [0xff, marker, 0, text.length + 2, ...[...text].map((c) => c.charCodeAt(0))];
    const extra = [
      ...segment(0xe1, "http://ns.adobe.com/xap/1.0/\0<x:xmpmeta lat=47/>"),
      ...segment(0xed, "Photoshop 3.0\0IPTC"),
      ...segment(0xfe, "taken at home"),
      ...segment(0xe2, "ICC_PROFILE\0profile"),
      ...segment(0xee, "Adobe\0\x64\0\0\0\0\x01"),
    ];
    const first = walk(photo).segments[1]!.start;
    const input = Uint8Array.from([...photo.subarray(0, first), ...extra, ...photo.subarray(first)]);
    const out = stripJpegMetadata(input);
    const markers = walk(out).segments.map((s) => s.marker);
    expect(markers).toEqual([0xe0, 0xe2, 0xee, ...walk(photo).segments.slice(2).map((s) => s.marker)]);
    expect(new TextDecoder("latin1").decode(out)).not.toMatch(/xmpmeta|Photoshop|taken at home|Exif/);
    expect(new TextDecoder("latin1").decode(out)).toMatch(/ICC_PROFILE/);
  });

  it("returns a truncated picture unchanged", () => {
    for (const length of [0, 1, 3, 10, 30, 100, 400]) {
      const cut = photo.subarray(0, length);
      expect(stripJpegMetadata(cut)).toBe(cut);
    }
  });
});

describe("stripJpegMetadata of what it cannot walk", () => {
  it.each([
    ["empty", []],
    ["text", [...new TextEncoder().encode("not a picture at all")]],
    ["a PNG", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]],
    ["a zero length", [0xff, 0xd8, 0xff, 0xe1, 0, 0, 1, 2, 3, 4, 5, 6]],
    ["a length of one", [0xff, 0xd8, 0xff, 0xe1, 0, 1, 1, 2, 3, 4, 5, 6]],
    ["a length past the end", [0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1, 2, 3, 4, 5, 6]],
    ["the end of the image before a scan", [0xff, 0xd8, 0xff, 0xe1, 0, 4, 1, 2, 0xff, 0xd9, 0, 0]],
    ["no scan", [0xff, 0xd8, 0xff, 0xe1, 0, 4, 1, 2, 0xff, 0xdb, 0, 4, 1, 2]],
  ])("returns %s as it came", (_what, bytes) => {
    const input = Uint8Array.from(bytes);
    expect(stripJpegMetadata(input)).toBe(input);
  });

  it("returns a picture with nothing to take out as it came", () => {
    const jfif = [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
    const input = Uint8Array.from([0xff, 0xd8, ...jfif, 0xff, 0xda, 0, 4, 1, 2, 9, 9, 0xff, 0xd9]);
    expect(stripJpegMetadata(input)).toBe(input);
  });
});
