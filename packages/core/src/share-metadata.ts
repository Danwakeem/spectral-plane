// The metadata a page needs for a decent preview when its link is shared
// (FDN-028). The platform injects nothing into artifacts, so publishing requires
// the publisher to have written it. A help to publishers, not a security control.
//
// The HTML is tokenized by the runtime's HTMLRewriter, so comments and the text
// of scripts, styles and titles are never read as tags. It builds no tree, so
// where the head ends is decided here, as the HTML parser does: at the first
// element or text that cannot be in a head. A meta after </head> but before any
// of those is still moved into the head by a browser, and counts.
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

const IN_HEAD = new Set(
  "html head base basefont bgsound link meta title style script noscript noframes template".split(" "),
);
/** Of those, the ones with content of their own: nothing in it is the head's. */
const HAS_CONTENT = new Set("title style script noscript noframes template".split(" "));

// Character references, including the spaces that sdk.ts has no need to know.
const read = (raw: string) => dereferenced(raw.replace(/&(?:nbsp;?|(?:NonBreakingSpace|ensp|emsp|thinsp);)/g, " "));

const PIECE = 4096;

/** The first of each required thing the head has, as the text a reader sees. */
async function inHead(html: string): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const record = (key: string, value: string) => found.has(key) || found.set(key, value);
  let ended = false;
  let depth = 0;
  let title: string | null = null;
  const rewriter = new HTMLRewriter()
    .on("*", {
      element(element) {
        if (ended) return;
        const tag = element.tagName.toLowerCase();
        if (depth === 0) {
          if (!IN_HEAD.has(tag)) {
            ended = true;
            return;
          }
          if (tag === "meta") {
            for (const attribute of ["name", "property"]) {
              const value = element.getAttribute(attribute);
              if (value !== null) {
                record(`${attribute}=${read(value).toLowerCase()}`, read(element.getAttribute("content") ?? ""));
              }
            }
          }
          if (tag === "title" && !found.has("title")) title = "";
        }
        if (HAS_CONTENT.has(tag)) {
          depth++;
          element.onEndTag(() => {
            depth--;
            if (tag === "title" && title !== null) {
              record("title", read(title));
              title = null;
            }
          });
        }
      },
    })
    .onDocument({
      text({ text }) {
        if (ended) return;
        if (title !== null) title += text;
        // Anything but ASCII whitespace ends a head; "&nbsp;" is not that.
        else if (depth === 0 && !/^[\t\n\f\r ]*$/.test(dereferenced(text))) ended = true;
      },
    });
  // Fed in pieces, and no further than the head: a handler call for every element
  // of a large page would cost far more than the rest of publishing. (The encoder
  // keeps a byte order mark; the rewriter must not see one, as it is not text.)
  const bytes = new TextEncoder().encode(html);
  let sent = html.charCodeAt(0) === 0xfeff ? 3 : 0;
  const source = new ReadableStream({
    pull(controller) {
      if (ended || sent >= bytes.length) controller.close();
      else controller.enqueue(bytes.slice(sent, (sent += PIECE)));
    },
  });
  try {
    await rewriter.transform(new Response(source)).arrayBuffer();
  } catch {
    // HTMLRewriter gives up on markup it cannot tokenize without a tree (such as
    // <select><xmp>). That is body markup: judge what was read up to there.
  }
  // A <title> never closed takes the rest of the document with it.
  if (title !== null) record("title", read(title));
  return found;
}

/** Why publishing must be refused for the page's share metadata, or null. */
export async function shareMetadataRefusal(html: string): Promise<string | null> {
  const found = await inHead(html);
  const missing = REQUIRED.filter(([key]) => !found.get(key)?.trim());
  if (missing.length === 0) return null;
  return (
    "html lacks share metadata, which makes the preview when its link is shared. " +
    `Missing or empty in <head>: ${missing.map(([, name]) => name).join(", ")}. ` +
    `Add inside <head>, with your own text:\n${missing.map(([, , example]) => example).join("\n")}`
  );
}
