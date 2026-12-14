// T-0076 experiment. Usage: node experiments/T-0076/check.mjs
// Reads look.css and sample.html beside it and prints: their sizes, the WCAG contrast of the
// token pairs that carry text, in light and in dark, and what the viewer's policy would say
// about each thing the sample loads. Local and free: no network, no browser.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const here = new URL("./", import.meta.url);
const css = readFileSync(new URL("look.css", here), "utf8");
const html = readFileSync(new URL("sample.html", here), "utf8");

const tokens = {};
for (const [, name, light, dark] of css.matchAll(/--look-([a-z-]+): light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\);/g)) {
  tokens[name] = { light, dark };
}
const channel = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// [foreground, background, the floor]: 4.5 for text (WCAG 2.2 AA, 1.4.3), 3 for a focus ring (1.4.11).
const PAIRS = [
  ["text", "bg", 4.5], ["text", "surface", 4.5], ["muted", "bg", 4.5], ["muted", "surface", 4.5],
  ["accent", "bg", 4.5], ["accent", "surface", 4.5], ["on-accent", "accent", 4.5], ["danger", "bg", 4.5],
];
let failed = 0;
console.log(`look.css: ${Buffer.byteLength(css)} bytes, ${gzipSync(css).length} gzipped, ${css.split("\n").length} lines`);
console.log(`sample.html: ${Buffer.byteLength(html)} bytes; classes used: ${(html.match(/class=/g) ?? []).length}; data-look used: ${(html.match(/data-look=/g) ?? []).length}`);
for (const [fg, bg, floor] of PAIRS) {
  for (const mode of ["light", "dark"]) {
    const ratio = contrast(tokens[fg][mode], tokens[bg][mode]);
    const ok = ratio >= floor;
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${mode.padEnd(5)} ${fg} on ${bg}: ${ratio.toFixed(2)} (floor ${floor})`);
  }
}

// What the page loads, against the viewer's policy as written in workers/view/src/header-constants.ts.
const policy = readFileSync(new URL("../../workers/view/src/header-constants.ts", here), "utf8");
const directive = (name) => new RegExp(`"(${name} [^"]*)"`).exec(policy)?.[1] ?? "(none: default-src 'none')";
console.log(`policy: ${directive("style-src")} | ${directive("font-src")} | ${directive("img-src")}`);
const urls = [...css.matchAll(/url\(([^)]*)\)/g)].map((m) => m[1]);
const imports = [...css.matchAll(/@import[^;]*;/g)].map((m) => m[0]);
console.log(`look.css loads: ${urls.length} url(), ${imports.length} @import, ${(css.match(/@font-face/g) ?? []).length} @font-face`);
if (urls.length || imports.length) failed++;
process.exit(failed ? 1 : 0);
