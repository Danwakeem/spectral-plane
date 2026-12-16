// T-0137: what the JPEG strip still had to close (data after the end of the image, APP2 that is not ICC, thumbnails,
// XMP before Exif) and the PNG strip. Pictures are built by hand, and the GPS fixture is used for a real JPEG.
import { stripJpegMetadata, stripPngMetadata } from "@spectral/core";
import small from "../smoke-test/fixtures/small-photo-with-gps-800x600.jpg?inline";
import { describe, expect, it } from "vitest";

const decode = (url: string) => Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0));
const photo = decode(small);
const hex = (b: Uint8Array | number[]) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const cat = (...parts: Array<number[] | Uint8Array>) => Uint8Array.from(parts.flatMap((p) => [...p]));
const seg = (marker: number, payload: number[]) => [0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 255, ...payload];
const hasGps = (b: Uint8Array) => ["0000002f000000010000002600000001", "2f000000010000002600000001000000"].some((m) => hex(b).includes(m));

const SOI = [0xff, 0xd8];
const EOI = [0xff, 0xd9];
const JFIF = seg(0xe0, [...text("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const DQT = seg(0xdb, [0, ...Array(64).fill(8)]);
const SOF = (marker: number, h: number, w: number) => seg(marker, [8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]);
const DHT = seg(0xc4, [0, ...Array(15).fill(0), 1, 7]);
const SOSH = seg(0xda, [1, 1, 0, 0, 63, 0]);
const EXIF_GPS = seg(0xe1, [...text("Exif\0\0"), 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x88, 0x25, 0, 4, 0, 0, 0, 1, 0, 0, 0, 100, 0, 0, 0, 0]);
const XMP = seg(0xe1, text("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta lat=47/>"));
const exifOrientation = (v: number) => seg(0xe1, [...text("Exif\0\0"), 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, v, 0, 0, 0, 0, 0, 0]);
// Entropy-coded data that holds a stuffed FF, a stuffed FF followed by D9, restart markers and fill bytes.
const DATA1 = [0x12, 0xff, 0x00, 0xd9, 0xff, 0xd0, 0x34, 0xff, 0xff, 0xd7, 0x56, 0xff, 0x00];
const DATA2 = [0x9a, 0xff, 0x00, 0xff, 0xd3, 0x01, 0x02];

describe("stripJpegMetadata, the end of the image (N1)", () => {
  it("cuts a second image, with its own GPS, after the first one's end", () => {
    const once = stripJpegMetadata(photo);
    expect(hasGps(once)).toBe(false);
    const twice = stripJpegMetadata(cat(photo, photo, [1, 2, 3]));
    expect(hasGps(cat(photo, photo))).toBe(true);
    expect(twice).toEqual(once);
    expect([...twice.subarray(-2)]).toEqual(EOI);
  });

  it("walks a progressive file: tables and scans kept, APPn and COM between scans dropped, trailing data gone", () => {
    const body = [...DQT, ...SOF(0xc2, 600, 800), ...DHT, ...SOSH, ...DATA1, ...DHT, ...SOSH, ...DATA2];
    const input = cat(SOI, JFIF, EXIF_GPS, body.slice(0, DQT.length + SOF(0xc2, 1, 1).length + DHT.length + SOSH.length + DATA1.length),
      EXIF_GPS, seg(0xfe, text("a comment")), DHT, SOSH, DATA2, EOI, SOI, EXIF_GPS, seg(0xda, [1, 2]), [7, 7], EOI);
    const out = stripJpegMetadata(input);
    expect(hex(out)).toBe(hex(cat(SOI, JFIF, body, EOI)));
  });

  it("is not fooled by a stuffed FF, FF D9 after FF 00, restart markers or fill bytes in the scan", () => {
    const input = cat(SOI, XMP, DQT, SOF(0xc0, 6, 8), SOSH, DATA1, DATA2, EOI, text("trailing data"));
    expect(hex(stripJpegMetadata(input))).toBe(hex(cat(SOI, DQT, SOF(0xc0, 6, 8), SOSH, DATA1, DATA2, EOI)));
  });

  it("returns the input unchanged when there is no end marker, or it cannot walk the file", () => {
    const noEnd = cat(SOI, XMP, DQT, SOF(0xc0, 6, 8), SOSH, DATA1, DATA2);
    expect(stripJpegMetadata(noEnd)).toBe(noEnd);
    const hierarchical = cat(SOI, XMP, seg(0xde, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]), DQT, SOSH, DATA1, EOI);
    expect(stripJpegMetadata(hierarchical)).toBe(hierarchical);
    const restartInHeader = cat(SOI, XMP, [0xff, 0xd0, 0, 0], DQT, SOSH, DATA1, EOI);
    expect(stripJpegMetadata(restartInHeader)).toBe(restartInHeader);
  });

  it("returns a picture with nothing to take out as it came", () => {
    const clean = cat(SOI, JFIF, DQT, SOF(0xc0, 6, 8), SOSH, DATA1, EOI);
    expect(stripJpegMetadata(clean)).toBe(clean);
  });

  it("keeps an APP2 only when it is an ICC profile", () => {
    const icc = seg(0xe2, [...text("ICC_PROFILE\0"), 1, 1, 9, 9]);
    const mpf = seg(0xe2, [...text("MPF\0"), 0x4d, 0x4d, 0, 0x2a]);
    const flashpix = seg(0xe2, text("FPXR\0\0"));
    const out = stripJpegMetadata(cat(SOI, JFIF, mpf, icc, flashpix, DQT, SOF(0xc0, 6, 8), SOSH, DATA1, EOI));
    expect(hex(out)).toBe(hex(cat(SOI, JFIF, icc, DQT, SOF(0xc0, 6, 8), SOSH, DATA1, EOI)));
  });
});

describe("stripJpegMetadata, thumbnails and orientation (N2, N3)", () => {
  it("takes the thumbnail out of JFIF and drops JFXX; the frame still says the same size", () => {
    const thumb = Array.from({ length: 12 }, (_, i) => 0x80 + i); // 2 x 2, 24-bit
    const jfifThumb = seg(0xe0, [...text("JFIF\0"), 1, 2, 1, 0, 72, 0, 72, 2, 2, ...thumb]);
    const jfxx = seg(0xe0, [...text("JFXX\0"), 0x10, 1, 2, 3, 4]);
    const out = stripJpegMetadata(cat(SOI, jfifThumb, jfxx, DQT, SOF(0xc0, 600, 800), SOSH, DATA1, EOI));
    const cleanJfif = seg(0xe0, [...text("JFIF\0"), 1, 2, 1, 0, 72, 0, 72, 0, 0]);
    expect(hex(out)).toBe(hex(cat(SOI, cleanJfif, DQT, SOF(0xc0, 600, 800), SOSH, DATA1, EOI)));
    expect(cleanJfif.length).toBe(18);
  });

  it("drops an APP0 that is neither JFIF nor long enough", () => {
    const stub = seg(0xe0, text("JFIF\0abc"));
    const out = stripJpegMetadata(cat(SOI, stub, DQT, SOF(0xc0, 6, 8), SOSH, DATA1, EOI));
    expect(hex(out)).toBe(hex(cat(SOI, DQT, SOF(0xc0, 6, 8), SOSH, DATA1, EOI)));
  });

  it("keeps the orientation when XMP comes before the Exif", () => {
    const out = stripJpegMetadata(cat(SOI, JFIF, XMP, exifOrientation(6), DQT, SOF(0xc0, 6, 8), SOSH, DATA1, EOI));
    const minimal = hex(cat(seg(0xe1, [...text("Exif\0\0"), 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0])));
    expect(hex(out)).toBe(hex(cat(SOI, JFIF)) + minimal + hex(cat(DQT, SOF(0xc0, 6, 8), SOSH, DATA1, EOI)));
    expect(new TextDecoder("latin1").decode(out)).not.toContain("xmpmeta");
  });

  it("takes the orientation from the first Exif, not from an Exif in a second image", () => {
    const out = stripJpegMetadata(cat(SOI, DQT, SOF(0xc0, 6, 8), SOSH, DATA1, EOI, SOI, exifOrientation(8), SOSH, [1], EOI));
    expect(hex(out)).toBe(hex(cat(SOI, DQT, SOF(0xc0, 6, 8), SOSH, DATA1, EOI)));
  });
});

describe("stripJpegMetadata never throws", () => {
  it("returns the input or a walkable picture for several hundred cut and flipped files", () => {
    const base = cat(SOI, JFIF, EXIF_GPS, DQT, SOF(0xc2, 600, 800), DHT, SOSH, DATA1, XMP, DHT, SOSH, DATA2, EOI, SOI, EXIF_GPS, EOI);
    let seed = 12345;
    const next = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n);
    for (let i = 0; i < 400; i++) {
      const input = Uint8Array.from(base.subarray(0, i % 3 === 0 ? next(base.length + 1) : base.length));
      for (let k = 0, flips = next(4); k < flips && input.length; k++) input[next(input.length)] = next(256);
      const out = stripJpegMetadata(input);
      if (out !== input) {
        expect(out[0]).toBe(0xff);
        expect(out[1]).toBe(0xd8);
        expect([...out.subarray(-2)]).toEqual(EOI);
        expect(out.length).toBeLessThan(input.length + 40); // at most the minimal Exif added
      }
    }
  });
});

const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const chunk = (type: string, data: number[], crc = [0xc1, 0xc2, 0xc3, 0xc4]) => [
  (data.length >>> 24) & 255, (data.length >> 16) & 255, (data.length >> 8) & 255, data.length & 255, ...text(type), ...data, ...crc,
];
const IHDR = chunk("IHDR", [0, 0, 0, 2, 0, 0, 0, 2, 8, 2, 0, 0, 0]);
const IDAT = chunk("IDAT", [1, 2, 3, 4, 5]);
const IEND = chunk("IEND", [], [0xae, 0x42, 0x60, 0x82]);

describe("stripPngMetadata (N4)", () => {
  it("drops eXIf, tEXt, zTXt, iTXt, tIME and unknown ancillary chunks and bytes after IEND; keeps the rest byte for byte", () => {
    const kept = [
      ...IHDR, ...chunk("sRGB", [0]), ...chunk("gAMA", [0, 1, 0, 0]), ...chunk("cHRM", Array(32).fill(1)), ...chunk("sBIT", [8, 8, 8]),
      ...chunk("pHYs", [0, 0, 11, 19, 0, 0, 11, 19, 1]), ...chunk("iCCP", [...text("p\0\0"), 9, 9]), ...chunk("PLTE", [1, 2, 3]),
      ...chunk("tRNS", [255]), ...IDAT, ...chunk("IDAT", [9, 9]), ...IEND,
    ];
    const withMeta = cat(SIG, IHDR, chunk("eXIf", text("GPS here")), chunk("tEXt", text("Author\0me")), chunk("zTXt", [1, 2]),
      chunk("iTXt", text("XML:com.adobe.xmp\0\0\0\0\0<x/>")), chunk("tIME", [7, 232, 12, 16, 1, 2, 3]), chunk("zzZz", [1]),
      kept.slice(IHDR.length, kept.length - IEND.length), IEND, text("trailing second picture"));
    const out = stripPngMetadata(withMeta);
    expect(hex(out)).toBe(hex(cat(SIG, kept)));
  });

  it("keeps the chunks of an animated PNG", () => {
    const apng = cat(SIG, IHDR, chunk("acTL", [0, 0, 0, 2, 0, 0, 0, 0]), chunk("fcTL", Array(26).fill(0)), IDAT,
      chunk("tEXt", text("a\0b")), chunk("fcTL", Array(26).fill(1)), chunk("fdAT", [0, 0, 0, 1, 5, 5]), IEND);
    const out = stripPngMetadata(apng);
    expect(hex(out)).toBe(hex(cat(SIG, IHDR, chunk("acTL", [0, 0, 0, 2, 0, 0, 0, 0]), chunk("fcTL", Array(26).fill(0)), IDAT,
      chunk("fcTL", Array(26).fill(1)), chunk("fdAT", [0, 0, 0, 1, 5, 5]), IEND)));
  });

  it("returns what it cannot walk, and a PNG with nothing to take out, as it came", () => {
    const clean = cat(SIG, IHDR, IDAT, IEND);
    const bad = [
      clean,
      cat(SIG, IHDR, IDAT), // no IEND
      cat([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0], IHDR, IDAT, IEND), // bad signature
      cat(SIG, IHDR, [0xff, 0xff, 0xff, 0xff], text("tEXt"), [1, 2, 3, 4], IEND), // a length past the end
      cat(SIG, IHDR, [0x80, 0, 0, 0], text("tEXt"), IEND), // a huge length
      Uint8Array.of(),
      Uint8Array.from(text("not a picture at all, far longer than a PNG header")),
    ];
    for (const input of bad) expect(stripPngMetadata(input)).toBe(input);
    for (let cut = 0; cut < clean.length; cut++) {
      const part = clean.subarray(0, cut);
      expect(stripPngMetadata(part)).toBe(part);
    }
  });

  it("never throws on cut and flipped files", () => {
    const base = cat(SIG, IHDR, chunk("tEXt", text("x")), IDAT, IEND, [1, 2]);
    let seed = 99;
    const next = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n);
    for (let i = 0; i < 400; i++) {
      const input = Uint8Array.from(base.subarray(0, next(base.length + 1)));
      for (let k = 0, flips = next(4); k < flips && input.length; k++) input[next(input.length)] = next(256);
      const out = stripPngMetadata(input);
      if (out !== input) expect(out.length).toBeLessThan(input.length);
    }
  });
});
