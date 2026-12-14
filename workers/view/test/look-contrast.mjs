// The tokens of @speck/look read from look.css, and the WCAG contrast of the pairs that carry text.
// oklch (what shadcn's theme is written in) to sRGB by the CSS Color 4 matrices.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export const LOOK_DIR = fileURLToPath(new URL("../assets/_sdk/@speck/look@0.1.0/", import.meta.url));

/** `{ background: { light: [l, c, h, alpha], dark: [...] }, ... }` for every `--x: light-dark(oklch(..), oklch(..))`. */
export async function tokens() {
  const css = await readFile(`${LOOK_DIR}look.css`, "utf8");
  const found = {};
  const color = /oklch\(([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+)%)?\)/;
  for (const [, name, light, dark] of css.matchAll(/--([a-z-]+): light-dark\((oklch\([^)]*\)), (oklch\([^)]*\))\);/g)) {
    const parse = (text) => {
      const [, l, c, h, alpha] = color.exec(text);
      return [Number(l), Number(c), Number(h), alpha === undefined ? 1 : Number(alpha) / 100];
    };
    found[name] = { light: parse(light), dark: parse(dark) };
  }
  return found;
}

function srgb([l, c, h]) {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return linear.map((v) => Math.min(1, Math.max(0, v)));
}

const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** WCAG contrast of two colours; a colour with an alpha is first laid over `under`. */
export function contrast(front, back, under = back) {
  const base = srgb(under);
  const over = (color) => srgb(color).map((v, i) => v * color[3] + base[i] * (1 - color[3]));
  const [hi, lo] = [luminance(over(front)), luminance(over(back))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** [foreground, background, floor]: 4.5 for text (WCAG 2.2 1.4.3), 3 for the focus ring (1.4.11). The pairs look.css uses. */
export const PAIRS = [
  ["foreground", "background", 4.5],
  ["card-foreground", "card", 4.5],
  ["foreground", "muted", 4.5], // code, kbd, pre
  ["primary-foreground", "primary", 4.5], // buttons
  ["secondary-foreground", "secondary", 4.5],
  ["look-destructive-foreground", "look-destructive-fill", 4.5], // the destructive button's text on its fill
  ["accent-foreground", "accent", 4.5], // mark, a hovered quiet button
  ["muted-foreground", "background", 4.5], // captions, table headers, lead text, placeholders
  ["muted-foreground", "card", 4.5],
  ["destructive", "background", 4.5],
  ["foreground", "background", 3], // the focus ring is drawn in --foreground
];
