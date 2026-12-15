// The picture a page names for its own link preview (R-0018 §7.4, T-0110): its `og:image`, when that is one of the
// page's own pictures at `<our origin>/i/<id>`. Read once, by the job that takes the page's screenshot, never when a
// card is drawn. Only the id comes out; the page's text goes nowhere. Like share-metadata.ts it uses the runtime's
// HTMLRewriter, which never reads tags in comments or in the text of scripts and styles.

/** The link ids newLinkId() mints (the same rule as capabilities.ts). */
const IMAGE_ID = /^\/i\/([0-9a-hjkmnp-tv-z]{26})$/;

/**
 * The id of the picture the page's first `og:image` names, when its address is `viewOrigin` + `/i/<id>`; else null
 * (none, another address, or markup the parser gives up on).
 */
export async function ownImageId(html: string, viewOrigin: string): Promise<string | null> {
  let found: string | null = null;
  let seen = false;
  try {
    const rewritten = new HTMLRewriter()
      .on("meta", {
        element(element) {
          if (seen) return;
          const property = (element.getAttribute("property") ?? element.getAttribute("name") ?? "").trim().toLowerCase();
          if (property !== "og:image") return;
          seen = true;
          let address: URL;
          try {
            address = new URL((element.getAttribute("content") ?? "").trim());
          } catch {
            return;
          }
          if (address.origin !== viewOrigin) return;
          found = IMAGE_ID.exec(address.pathname)?.[1] ?? null;
        },
      })
      .transform(new Response(html));
    await rewritten.arrayBuffer();
  } catch {
    return null;
  }
  return found;
}
