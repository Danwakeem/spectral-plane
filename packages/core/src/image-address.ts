// Which addresses the service will fetch a picture from (R-0014 §5, T-0088). The one place these rules are written:
// the capability applies them to the address it is given, and the fetcher applies them again to every redirect,
// through the function the capability hands it. No platform type here (AP-009).

/** The longest address accepted, in characters. */
export const MAX_IMAGE_ADDRESS_LENGTH = 2_000;
/** Redirects followed after the first request. A third is refused. */
export const MAX_IMAGE_REDIRECTS = 2;
/** The bound on the whole fetch: the request and the reading of its body. */
export const IMAGE_FETCH_TIMEOUT_MS = 10_000;

/** These and every name below them are ours (or the platform's) and are never fetched from. */
const OWN_SUFFIXES = ["speck.page", "workers.dev"];
/** A name that ends in one of these is not on the public internet. */
const PRIVATE_TLDS = ["localhost", "local", "internal", "lan", "home.arpa"];

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * The address as a URL if it may be fetched, else null: `https` only, the default port, no user name or password,
 * a host name of at least two labels that ends in a letter (so never an IP number, whatever its spelling: the URL
 * parser turns decimal, hex and octal forms into dotted numbers, which end in a digit, and v6 forms are bracketed),
 * not ours (`speck.page`, `workers.dev`, and `ownHosts`, which the adapter takes from its configuration), not a
 * name that is local by its ending, and at most 2,000 characters.
 */
export function imageAddress(text: unknown, ownHosts: readonly string[] = []): URL | null {
  if (typeof text !== "string" || text.length === 0 || text.length > MAX_IMAGE_ADDRESS_LENGTH) return null;
  // The URL parser drops tabs and line breaks and trims spaces: an address that depends on that is refused.
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return null;
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "") return null;
  const host = url.hostname.toLowerCase();
  const labels = host.split(".");
  // A trailing dot gives an empty last label and would let "speck.page." past the checks below.
  if (labels.length < 2 || labels.length > 127 || host.length > 253 || !labels.every((label) => LABEL.test(label))) return null;
  if (!/^[a-z]/.test(labels.at(-1)!)) return null;
  const under = (name: string) => host === name || host.endsWith(`.${name}`);
  if ([...OWN_SUFFIXES, ...ownHosts.map((own) => own.toLowerCase())].some(under)) return null;
  if (PRIVATE_TLDS.some(under)) return null;
  return url;
}
