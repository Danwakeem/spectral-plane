// The metadata a page needs for a decent preview when its link is shared
// (FDN-028). Publishing requires the publisher to have written it. The platform
// injects nothing into artifacts, with ONE exception (FDN-061, T-0112): the
// preview's picture. A page with no preview picture of its own is served with
// our `og:image` tags added at one fixed place, once it has a screenshot
// (preview-tags.ts, decided in preview-slot.ts). A help to publishers, not a security control.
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

/** The size of the pieces the page is read in. */
export const SHARE_CHUNK_BYTES = 4096;

/**
 * The required things the page has with something in them, or null if the parser
 * could not finish it. Reading stops once it has them all.
 */
async function present(html: string): Promise<Set<string> | null> {
  const found = new Set<string>();
  // The text so far of the page's <title> being read.
  let title: string | null = null;
  const bytes = new TextEncoder().encode(html);
  let sent = 0;
  const source = new ReadableStream({
    pull(controller) {
      if (sent >= bytes.length) controller.close();
      else controller.enqueue(bytes.slice(sent, (sent += SHARE_CHUNK_BYTES)));
    },
  });
  const read = new HTMLRewriter()
    .on("title", {
      element(element) {
        // An SVG's <title> names a drawing, not the page.
        title = element.namespaceURI === "http://www.w3.org/1999/xhtml" ? "" : null;
      },
      text({ text, lastInTextNode }) {
        if (title === null) return;
        title += text;
        // Judged only whole: "&nb" would look like something.
        if (lastInTextNode && !blank(title)) found.add("title");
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
    })
    .transform(new Response(source))
    .body!.getReader();
  try {
    while (!(await read.read()).done) {
      if (REQUIRED.every(([key]) => found.has(key))) {
        await read.cancel();
        break;
      }
    }
  } catch {
    // HTMLRewriter gives up on some markup, valid <select> content included. The
    // rest is unread, so nothing can be called missing.
    return null;
  }
  return found;
}

/** Why publishing must be refused for the page's share metadata, or null. */
export async function shareMetadataRefusal(html: string): Promise<string | null> {
  const found = await present(html);
  if (found === null) return null;
  const missing = REQUIRED.filter(([key]) => !found.has(key));
  if (missing.length === 0) return null;
  return (
    "html lacks share metadata, which makes the preview when its link is shared. " +
    `Missing or blank: ${missing.map(([, name]) => name).join(", ")}. ` +
    `Add or fill in these tags in <head>, with your own text:\n${missing.map(([, , example]) => example).join("\n")}`
  );
}
