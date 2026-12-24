// The two shapes a connected domain is made of (R-0027 §7 "Host names", §8 "Short names"), each defined once. Reading
// uses them now; connecting a domain and naming a page (later builds) must use the same ones.

/** Names no page may have: paths the viewer or Cloudflare uses, or may. */
export const RESERVED_PAGE_NAMES: ReadonlySet<string> = new Set(["a", "i", "s", "sdk", "cdn-cgi", "favicon", "robots", "sitemap"]);

// No dot and no "_", so robots.txt, favicon.*, .well-known and _sdk are never names.
const NAME_CHARACTERS = /^[a-z0-9-]+$/;
const MAX_PAGE_NAME = 63;
// The shape of a link id: reserved, so that /s/<…> is never ambiguous.
const LINK_ID_SHAPE = /^[0-9a-hjkmnp-tv-z]{26}$/;

/**
 * Why `name` may not be a page's short name, in words for the person, or null if it may: 1 to 63 of a-z, 0-9 and "-", no "-" at either end, not reserved, not shaped as a
 * link id. The one rule, for setting a name and for reading one.
 */
export function pageNameProblem(name: string): string | null {
  if (name === "") return "a short name needs at least one character";
  if (!NAME_CHARACTERS.test(name)) return 'a short name may use only the letters a to z, the digits 0 to 9 and "-"';
  if (name.startsWith("-") || name.endsWith("-")) return 'a short name cannot start or end with "-"';
  if (name.length > MAX_PAGE_NAME) return `a short name is at most ${MAX_PAGE_NAME} characters`;
  if (RESERVED_PAGE_NAMES.has(name)) return `"${name}" is a word the service keeps for itself`;
  if (LINK_ID_SHAPE.test(name)) return "a short name cannot have the shape of a link id (26 letters and digits)";
  return null;
}

/** Whether `name` may be a page's short name (`pageNameProblem`). */
export function isPageName(name: unknown): name is string {
  return typeof name === "string" && pageNameProblem(name) === null;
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

// ---- The name a person may connect (T-0260, FDN-101) --------------------------------------------------------------

/** Names under these are ours or nobody's: never a customer's domain. */
const REFUSED_SUFFIXES = ["speck.page", "workers.dev", "localhost", "local", "internal", "arpa", "onion", "invalid"];
// Common two-part public suffixes, under which three labels are still a whole domain. Not the full public suffix list: a whole domain
// under a rarer suffix passes here and then cannot pass the DNS check (no DNS host serves a CNAME at a domain's own name beside its
// name servers, and one that flattens it answers with addresses), so nothing is created for it.
const TWO_PART_SUFFIXES: ReadonlySet<string> = new Set(
  ("co.uk org.uk me.uk ac.uk gov.uk net.uk com.au net.au org.au co.nz org.nz co.jp ne.jp or.jp co.in co.za com.br com.cn com.mx com.ar com.tr " +
    "com.sg com.hk co.kr com.tw").split(" "),
);
const WHOLE_DOMAIN_WORDS = "that is a whole domain, and only a subdomain of one can be connected, such as pages.yourdomain.com";

/**
 * The host name a person asked to connect, as it is stored and compared, or why it is refused. It goes through `normalHost` (so no wildcard,
 * IP address, port, path, user or single label passes), then must be a subdomain that is not ours and not a name that is never public.
 */
export function domainName(input: unknown): { hostname: string } | { problem: string } {
  if (typeof input !== "string" || input.trim() === "") return { problem: "type the name to connect, such as pages.yourdomain.com" };
  const hostname = normalHost(input.trim());
  if (hostname === null) return { problem: "that is not a host name. Type only the name, such as pages.yourdomain.com, without https://, a path, a port or *" };
  if (REFUSED_SUFFIXES.some((s) => hostname === s || hostname.endsWith(`.${s}`))) return { problem: "that name cannot be connected. Use a subdomain of a domain you own" };
  const labels = hostname.split(".");
  if (labels.length < 3 || (labels.length === 3 && TWO_PART_SUFFIXES.has(labels.slice(1).join(".")))) return { problem: WHOLE_DOMAIN_WORDS };
  return { hostname };
}
