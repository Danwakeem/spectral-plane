// The link preview's tags (R-0018 §8, T-0112, FDN-061). A page with no preview picture of its own is served with
// ONE fixed string added right after its first `<head>` start tag, naming the page's screenshot. This file is the
// only place that string is built and the only place a page is transformed to add it: the API uses it at publish
// to decide whether it may be added (`previewSlotOf`), the viewer uses it at serve time (`addPreviewTags`).
// Imported by the viewer, so it imports nothing.

/** What a version is served with: nothing added, `og:image` and its size, or those and `twitter:card`. */
export type PreviewSlot = 0 | 1 | 2;

/** The link ids newLinkId() mints: 26 lowercase Crockford base32 characters. */
const LINK_ID = /^[0-9a-hjkmnp-tv-z]{26}$/;

/** The picture's size (R-0018 §7.5: the screenshot is taken at 1200 x 630). */
const WIDTH = 1200;
const HEIGHT = 630;

/**
 * The string added for a page, or null if any of its parts is not what it must be. Its only variable parts are the
 * artifact origin (the viewer's own setting), the link id the viewer already matched, and a whole number: nothing
 * from the page, a request header or a stored string can reach it.
 */
export function previewTags(origin: string, linkId: string, version: number, slot: PreviewSlot): string | null {
  if (slot !== 1 && slot !== 2) return null;
  if (!LINK_ID.test(linkId) || !Number.isSafeInteger(version) || version < 1) return null;
  if (!/^https:\/\/[a-z0-9.-]+$/.test(origin)) return null;
  return (
    `<meta property="og:image" content="${origin}/a/${linkId}/preview.jpg?v=${version}">` +
    `<meta property="og:image:width" content="${WIDTH}"><meta property="og:image:height" content="${HEIGHT}">` +
    (slot === 2 ? '<meta name="twitter:card" content="summary_large_image">' : "")
  );
}

// The content type the viewer serves a page with: the transform reads the bytes as UTF-8, as every browser told so does.
const HTML_TYPE = { "Content-Type": "text/html; charset=utf-8" };

/** The page's bytes with `tags` added as markup right after its first `<head>` start tag, and nothing else changed. */
export async function addPreviewTags(html: Uint8Array, tags: string): Promise<Uint8Array> {
  let done = false;
  const out = new HTMLRewriter()
    .on("head", {
      element(element) {
        if (done) return;
        done = true;
        element.prepend(tags, { html: true });
      },
    })
    .transform(new Response(html, { headers: HTML_TYPE }));
  return new Uint8Array(await out.arrayBuffer());
}
