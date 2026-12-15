// The viewer's security header set (R-0003 section 1.5), as data. scripts/deploy-guard
// holds this file to no dependencies, template literals or escapes.

/** Stands for "<artifact origin>/_sdk/" in the policy. */
export const SDK_SOURCE = "{sdk}";
/** Stands for "<artifact origin>/s/" in the policy: the one address a page may send requests to (R-0007 section 5). */
export const STATE_SOURCE = "{state}";
/** Stands for "<artifact origin>/i/" in the policy: the pictures agents added to pages (R-0014 section 2, T-0084). */
export const IMAGE_SOURCE = "{images}";
/** Stand for "<artifact origin>/favicon.ico" and "<artifact origin>/favicon.svg" in a page's policy: exactly these two addresses, no prefix (T-0117). */
export const FAVICON_ICO_SOURCE = "{favicon-ico}";
export const FAVICON_SVG_SOURCE = "{favicon-svg}";

export const CSP = [
  "sandbox allow-scripts",
  "default-src 'none'",
  "script-src 'unsafe-inline' {sdk}",
  "style-src 'unsafe-inline' {sdk}",
  "img-src data: blob: {sdk} {images}",
  "font-src data: {sdk}",
  "media-src data: blob:",
  "connect-src {state}",
  "form-action 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "webrtc 'block'",
].join("; ");

// A live page's policy (T-0117): the policy above, and in img-src the planet's two addresses. A browser applies the page's img-src to
// its own request for the tab's icon, so without them a page shows no icon. Every other answer keeps the policy above.
export const PAGE_CSP = CSP.replace(IMAGE_SOURCE, IMAGE_SOURCE + " " + FAVICON_ICO_SOURCE + " " + FAVICON_SVG_SOURCE);

export const SECURITY_HEADERS: [string, string][] = [
  ["Referrer-Policy", "no-referrer"],
  ["X-Content-Type-Options", "nosniff"],
  ["X-Robots-Tag", "noindex, nofollow"],
  // no-transform: Cloudflare's proxy must not rewrite an artifact (R-0003 section 1.5).
  ["Cache-Control", "no-store, no-transform"],
  ["Cross-Origin-Opener-Policy", "same-origin"],
  ["Permissions-Policy", "camera=(), microphone=(), geolocation=(), usb=(), payment=(), clipboard-read=()"],
];

// What a /s/ answer adds to the set above, so that a sandboxed page (whose origin is null) may read it.
// This is the one place the viewer names a CORS header (scripts/deploy-guard).
export const STATE_ANSWER_HEADERS: [string, string][] = [["Access-Control-Allow-Origin", "*"]];

// What a favicon answer sets in place of "no-store" above: its bytes never change and hold nothing of anyone's, so a browser may keep them.
// Everything else of the set still applies, no-transform included (T-0112).
export const FAVICON_HEADERS: [string, string][] = [["Cache-Control", "public, max-age=86400, no-transform"]];
