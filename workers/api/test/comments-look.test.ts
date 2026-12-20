// T-0097: the comments interface (page-preview.html) is one file that loads nothing, so it carries its own copy of the app's
// shadcn tokens and of the few Lucide icons it draws. This keeps both in step with the app's own sources (app-style.ts, icons.ts).
import { describe, expect, it } from "vitest";
import { STYLE } from "../src/app-style";
import { icon, type IconName } from "../src/icons";
import PAGE_PREVIEW_HTML from "../src/page-preview.html";

/** `--name: value;` pairs of the first block that starts at `open`, by custom property name. */
function tokens(text: string, open: string): Record<string, string> {
  const start = text.indexOf(open);
  expect(start, open).toBeGreaterThanOrEqual(0);
  const body = text.slice(start + open.length, text.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/(--[a-z-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
}

describe("the comments interface keeps the app's look", () => {
  it("has the app's tokens, light and dark, by value", () => {
    const light = tokens(STYLE, ":root {");
    const dark = tokens(STYLE, "@media (prefers-color-scheme: dark) {\n  :root:not([data-mode=\"light\"]) {");
    const COLOURS = Object.keys(light).filter((k) => !["--radius", "--mono"].includes(k));
    expect(COLOURS.length).toBeGreaterThan(15);
    expect(tokens(PAGE_PREVIEW_HTML, "  :root {")).toEqual(Object.fromEntries(COLOURS.map((k) => [k, light[k]])));
    // The same dark values twice: for a chat app that says "dark", and for the system's own setting when it says nothing.
    expect(tokens(PAGE_PREVIEW_HTML, ':root:not([data-theme="light"]) {')).toEqual(dark);
    expect(tokens(PAGE_PREVIEW_HTML, ':root[data-theme="dark"] {')).toEqual({ ...dark });
  });

  it("draws only Lucide icons copied from icons.ts, unchanged", () => {
    const block = /const ICONS = \{([\s\S]*?)\n\};/.exec(PAGE_PREVIEW_HTML)![1]!;
    const names = [...block.matchAll(/^\s*"?([a-z0-9-]+)"?: '(.*)',$/gm)];
    expect(names.length).toBeGreaterThanOrEqual(5);
    for (const [, name, inner] of names) expect(icon(name as IconName), name).toContain(inner);
  });
});
