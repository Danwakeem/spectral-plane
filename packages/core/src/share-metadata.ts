// The metadata a page needs for a decent preview when its link is shared
// (FDN-028). The platform injects nothing into artifacts, so publishing requires
// the publisher to have written it. A help to publishers, not a security control.
//
// Each tag counts wherever it is. The runtime's HTMLRewriter never reads tags in
// comments or in the text of scripts, styles and other raw-text elements.
// No maximum lengths: apps cut long text to fit, each differently, and the whole
// page is already capped.

import { dereferenced } from "./sdk";

const REQUIRED = [
  ["title", "<title>", "<title>Q3 launch plan</title>"],
  [
    "name=description",
    '<meta name="description">',
    '<meta name="description" content="Dates, owners and open risks for the Q3 launch.">',
  ],
  ["property=og:title", '<meta property="og:title">', '<meta property="og:title" content="Q3 launch plan">'],
  [
    "property=og:description",
    '<meta property="og:description">',
    '<meta property="og:description" content="Dates, owners and open risks for the Q3 launch.">',
  ],
] as const;

/** The documented example: every required tag. */
export const SHARE_METADATA_EXAMPLE = REQUIRED.map(([, , example]) => example).join("\n");

// Whether a whole value says anything; "&nbsp;" is a space that sdk.ts has no need to know.
const blank = (raw: string) => dereferenced(raw.replace(/&nbsp;?/g, " ")).trim() === "";

/** The required things the page has with something in them. */
async function present(html: string): Promise<Set<string>> {
  const found = new Set<string>();
  const titles: string[] = [];
  let collecting = false;
  const rewriter = new HTMLRewriter()
    .on("title", {
      element(element) {
        // An SVG's <title> names a drawing, not the page.
        collecting = element.namespaceURI === "http://www.w3.org/1999/xhtml";
        if (collecting) titles.push("");
      },
      text({ text }) {
        if (collecting) titles[titles.length - 1] += text;
      },
    })
    .on("meta", {
      element(element) {
        if (blank(element.getAttribute("content") ?? "")) return;
        for (const attribute of ["name", "property"]) {
          const value = element.getAttribute(attribute);
          if (value !== null) found.add(`${attribute}=${dereferenced(value).toLowerCase()}`);
        }
      },
    });
  try {
    await rewriter.transform(new Response(html)).arrayBuffer();
  } catch {
    // HTMLRewriter gives up on a little invalid markup (such as <select><xmp>):
    // judge what was read up to there.
  }
  if (titles.some((title) => !blank(title))) found.add("title");
  return found;
}

/** Why publishing must be refused for the page's share metadata, or null. */
export async function shareMetadataRefusal(html: string): Promise<string | null> {
  const found = await present(html);
  const missing = REQUIRED.filter(([key]) => !found.has(key));
  if (missing.length === 0) return null;
  return (
    "html lacks share metadata, which makes the preview when its link is shared. " +
    `Missing or blank: ${missing.map(([, name]) => name).join(", ")}. ` +
    `Add or fill in these tags in <head>, with your own text:\n${missing.map(([, , example]) => example).join("\n")}`
  );
}
