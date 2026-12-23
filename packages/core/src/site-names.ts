// The two shapes a connected domain is made of (R-0027 §7 "Host names", §8 "Short names"), each defined once. Reading
// uses them now; connecting a domain and naming a page (later builds) must use the same ones.

/** Names no page may have: paths the viewer or Cloudflare uses, or may. */
export const RESERVED_PAGE_NAMES: ReadonlySet<string> = new Set(["a", "i", "s", "sdk", "cdn-cgi", "favicon", "robots", "sitemap"]);

// No dot and no "_", so robots.txt, favicon.*, .well-known and _sdk are never names.
const PAGE_NAME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
// The shape of a link id: reserved, so that /s/<…> is never ambiguous.
const LINK_ID_SHAPE = /^[0-9a-hjkmnp-tv-z]{26}$/;

/** Whether `name` may be a page's short name: 1 to 63 of a-z, 0-9 and "-", no "-" at either end, not reserved, not shaped as a link id. */
export function isPageName(name: unknown): name is string {
  return typeof name === "string" && PAGE_NAME.test(name) && !RESERVED_PAGE_NAMES.has(name) && !LINK_ID_SHAPE.test(name);
}

// Two labels or more; the last starts with a letter, so no IP address passes.
const HOST_NAME = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * A host name as it is stored and compared: parsed as a URL's host (lower-case, punycode), one trailing dot dropped.
 * Null for anything with a port, a path, a wildcard, user information or an escape, for an IP address and for a single label.
 */
export function normalHost(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 254 || /[\s/\\?#@*:%[\]]/.test(input)) return null;
  let host: string;
  try {
    host = new URL(`http://${input}`).hostname;
  } catch {
    return null;
  }
  host = host.replace(/\.$/, "");
  return HOST_NAME.test(host) ? host : null;
}
