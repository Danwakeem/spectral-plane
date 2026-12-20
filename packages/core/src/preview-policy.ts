// The policy a page is held to inside the chat (R-0015 §3, way B): the viewer's own, less the two directives
// a <meta> cannot carry. It is built from the viewer's constant, imported and never copied, so that the two
// cannot drift apart.
import { CSP, IMAGE_SOURCE, SDK_SOURCE, SECURITY_HEADERS, STATE_SOURCE } from "../../../workers/view/src/header-constants";

/** The directives of the viewer's policy that a <meta> element cannot carry (`sandbox` becomes the frame's attribute). */
const NOT_IN_A_META = ["sandbox", "frame-ancestors"];

/** The viewer's policy for a page on `origin` (like `https://speck.page`), less `sandbox` and `frame-ancestors`. */
export function previewPolicy(origin: string): string {
  return CSP.split("; ")
    .filter((directive) => !NOT_IN_A_META.includes(directive.split(" ")[0]!))
    .join("; ")
    .replaceAll(SDK_SOURCE, origin + "/_sdk/")
    .replaceAll(STATE_SOURCE, origin + "/s/")
    .replaceAll(IMAGE_SOURCE, origin + "/i/");
}

/**
 * The policy of the frame address of the app (R-0019 §4.2, T-0119), sent as the answer's own header: the viewer's policy for a page on
 * `origin`, built from the same constant `previewPolicy` starts from (`CSP`, not the live page's `PAGE_CSP`), with exactly three changes:
 * `connect-src 'none'` (the page has no network here, as in the chat), `frame-ancestors 'self'` (only the app may frame it) and
 * `base-uri <origin>/` (so that our own <base> at byte 0 is allowed; the <meta> that follows still says `base-uri 'none'`).
 * `sandbox allow-scripts` stays: it is what makes the document's origin opaque wherever it is opened.
 */
export function framePolicy(origin: string): string {
  const changed: Record<string, string> = { "connect-src": "connect-src 'none'", "frame-ancestors": "frame-ancestors 'self'", "base-uri": `base-uri ${origin}/` };
  return CSP.split("; ")
    .map((directive) => changed[directive.split(" ")[0]!] ?? directive)
    .join("; ")
    .replaceAll(SDK_SOURCE, origin + "/_sdk/")
    .replaceAll(STATE_SOURCE, origin + "/s/")
    .replaceAll(IMAGE_SOURCE, origin + "/i/");
}

/** The whole header set of the frame address: the policy above, the viewer's other security headers (less `Cross-Origin-Opener-Policy`, which does nothing in a frame), and the type. */
export function frameHeaders(origin: string): [string, string][] {
  return [
    ["Content-Security-Policy", framePolicy(origin)],
    ["Content-Type", "text/html; charset=utf-8"],
    ...SECURITY_HEADERS.filter(([name]) => name !== "Cross-Origin-Opener-Policy"),
  ];
}

/**
 * The still form of the frame address (T-0185): the frame policy with `sandbox` bare (no `allow-scripts`, nothing else allowed) and
 * `script-src 'none'`. The page is shown as it is before any script runs, and cannot take the keyboard focus.
 */
export function stillPolicy(origin: string): string {
  return framePolicy(origin)
    .split("; ")
    .map((directive) => (directive.startsWith("sandbox") ? "sandbox" : directive.startsWith("script-src ") ? "script-src 'none'" : directive))
    .join("; ");
}

/** The header set of the still form: the frame's, with the still policy. */
export function stillHeaders(origin: string): [string, string][] {
  return frameHeaders(origin).map(([name, value]): [string, string] => (name === "Content-Security-Policy" ? [name, stillPolicy(origin)] : [name, value]));
}
