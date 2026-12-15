// Whether a version is served with the link preview's tags (R-0018 §8.2, T-0112): decided once, when it is saved.
import { addPreviewTags, previewTags, type PreviewSlot } from "./preview-tags";
import { dereferenced } from "./sdk";

// The content type the viewer serves a page with.
const HTML_TYPE = { "Content-Type": "text/html; charset=utf-8" };

/** Where `needle` first occurs in `bytes`, or -1. */
function indexOfBytes(bytes: Uint8Array, needle: Uint8Array): number {
  outer: for (let i = 0; i + needle.length <= bytes.length; i++) {
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

// What the property or name of a <meta> says when it is a picture the page chose for its own preview.
const OWN_PICTURE = new Set(["og:image", "og:image:url", "og:image:secure_url", "twitter:image", "twitter:image:src"]);

const attributeText = (raw: string | null) => (raw === null ? "" : dereferenced(raw).trim().toLowerCase());

/**
 * What a version is served with, decided once when it is saved, never when it is served (R-0018 §8.2):
 * - 0 (nothing added) if any `<meta>` anywhere has a `property` or `name` that, trimmed and lower-cased, is one of
 *   `og:image`, `og:image:url`, `og:image:secure_url`, `twitter:image` or `twitter:image:src`, whatever its content,
 *   how many there are or where; if the page has no explicit `<head>` start tag; if the parser gives up; or if adding
 *   the tags would change any byte of the page other than adding them.
 * - Otherwise 2 (add `og:image` and `twitter:card`), or 1 (add `og:image` only) if the page has a `twitter:card` of
 *   its own: ours is never added beside it (A7).
 * Tags in comments, scripts and styles are not tags: the parser never reads them.
 */
export async function previewSlotOf(html: Uint8Array): Promise<PreviewSlot> {
  try {
    let own = false;
    let card = false;
    let head = false;
    const read = new HTMLRewriter()
      .on("head", {
        element() {
          head = true;
        },
      })
      .on("meta", {
        element(element) {
          for (const attribute of ["property", "name"]) {
            const value = attributeText(element.getAttribute(attribute));
            if (OWN_PICTURE.has(value)) own = true;
            if (value === "twitter:card") card = true;
          }
        },
      })
      .transform(new Response(html, { headers: HTML_TYPE }));
    await read.arrayBuffer();
    if (own || !head) return 0;
    const slot: PreviewSlot = card ? 1 : 2;
    // The same transform the viewer will run, on this very page: only the added string may differ.
    const sample = previewTags("https://example.test", "0".repeat(26), 1, slot)!;
    const added = await addPreviewTags(html, sample);
    const needle = new TextEncoder().encode(sample);
    const at = indexOfBytes(added, needle);
    if (at < 0 || added.length !== html.length + needle.length) return 0;
    for (let i = 0; i < at; i++) if (added[i] !== html[i]) return 0;
    for (let i = at + needle.length; i < added.length; i++) if (added[i] !== html[i - needle.length]) return 0;
    return slot;
  } catch {
    // HTMLRewriter gives up on some markup: then nothing is added.
    return 0;
  }
}
