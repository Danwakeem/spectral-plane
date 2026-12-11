// Every response the viewer generates goes through withSecurityHeaders (R-0003
// section 1.5, G4). The result depends on the two arguments only: never on a flag.
import { CSP, SDK_SOURCE, SECURITY_HEADERS, STATE_SOURCE } from "./header-constants";

export function withSecurityHeaders(response: Response, artifactOrigin: string): Response {
  const secured = new Response(response.body, response);
  for (const [name, value] of SECURITY_HEADERS) secured.headers.set(name, value);
  secured.headers.set(
    "Content-Security-Policy",
    CSP.replaceAll(SDK_SOURCE, artifactOrigin + "/_sdk/").replaceAll(STATE_SOURCE, artifactOrigin + "/s/"),
  );
  return secured;
}
