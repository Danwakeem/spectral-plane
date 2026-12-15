// Every response the viewer generates goes through withSecurityHeaders (R-0003
// section 1.5, G4), and a live page through withPageSecurityHeaders (T-0117). The result depends on the
// two arguments only: never on a flag.
import { CSP, FAVICON_ICO_SOURCE, FAVICON_SVG_SOURCE, IMAGE_SOURCE, PAGE_CSP, SDK_SOURCE, SECURITY_HEADERS, STATE_SOURCE } from "./header-constants";

function secure(response: Response, artifactOrigin: string, policy: string): Response {
  const secured = new Response(response.body, response);
  for (const [name, value] of SECURITY_HEADERS) secured.headers.set(name, value);
  secured.headers.set(
    "Content-Security-Policy",
    policy
      .replaceAll(SDK_SOURCE, artifactOrigin + "/_sdk/")
      .replaceAll(STATE_SOURCE, artifactOrigin + "/s/")
      .replaceAll(IMAGE_SOURCE, artifactOrigin + "/i/")
      .replaceAll(FAVICON_ICO_SOURCE, artifactOrigin + "/favicon.ico")
      .replaceAll(FAVICON_SVG_SOURCE, artifactOrigin + "/favicon.svg"),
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
