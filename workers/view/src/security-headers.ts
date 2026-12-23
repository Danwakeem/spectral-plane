// Every response the viewer generates goes through withSecurityHeaders (R-0003
// section 1.5, G4), and a live page through withPageSecurityHeaders (T-0117); a connected domain's through the two
// Site functions (T-0236). The result depends on the arguments only: never on a flag.
import { CSP, FAVICON_ICO_SOURCE, FAVICON_SVG_SOURCE, IMAGE_SOURCE, PAGE_CSP, SDK_SOURCE, SECURITY_HEADERS, STATE_SOURCE } from "./header-constants";

// siteOrigin is a connected domain's https origin, built from its stored host name, never from a request. Its answers
// name both origins, since a page there may use relative addresses or speck.page ones. Without it, speck.page alone.
function secure(response: Response, artifactOrigin: string, policy: string, siteOrigin?: string): Response {
  const secured = new Response(response.body, response);
  const sources = (path: string) => (siteOrigin === undefined ? artifactOrigin + path : artifactOrigin + path + " " + siteOrigin + path);
  for (const [name, value] of SECURITY_HEADERS) secured.headers.set(name, value);
  secured.headers.set(
    "Content-Security-Policy",
    policy
      .replaceAll(SDK_SOURCE, sources("/_sdk/"))
      .replaceAll(STATE_SOURCE, sources("/s/"))
      .replaceAll(IMAGE_SOURCE, sources("/i/"))
      .replaceAll(FAVICON_ICO_SOURCE, sources("/favicon.ico"))
      .replaceAll(FAVICON_SVG_SOURCE, sources("/favicon.svg")),
  );
  return secured;
}

export function withSecurityHeaders(response: Response, artifactOrigin: string): Response {
  return secure(response, artifactOrigin, CSP);
}

/** The same set for a live page, whose policy also lets the browser load the planet for the tab. */
export function withPageSecurityHeaders(response: Response, artifactOrigin: string): Response {
  return secure(response, artifactOrigin, PAGE_CSP);
}

export function withSiteSecurityHeaders(response: Response, artifactOrigin: string, siteOrigin: string): Response {
  return secure(response, artifactOrigin, CSP, siteOrigin);
}

export function withSitePageSecurityHeaders(response: Response, artifactOrigin: string, siteOrigin: string): Response {
  return secure(response, artifactOrigin, PAGE_CSP, siteOrigin);
}
