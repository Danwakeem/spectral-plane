// The look cookie (T-0194): the person's mode and theme, so that the server can paint the first frame in them. It holds only those two
// words, from a closed list, and it is not a secret and not a sign-in signal: nothing but the colours reads it. The app writes it from
// script (workers/api/app/src/lib/appearance.ts), so it is not HttpOnly.
import { cookieOf } from "./app";

export const LOOK = "spectral-look";
const VALUE = /^(system|light|dark)\.(normal|arcade)$/;

/** The mode and the theme in the request's cookie, or null for no cookie, a repeated one or any value outside the closed list. */
export function lookOf(request: Request): { mode: "system" | "light" | "dark"; theme: "normal" | "arcade" } | null {
  const found = VALUE.exec(cookieOf(request, LOOK) ?? "");
  return found ? { mode: found[1] as "system" | "light" | "dark", theme: found[2] as "normal" | "arcade" } : null;
}

/** An HTML answer with the look put on its `<html>` element (the attributes the CSS keys on, as the app sets them); any other answer as it was. */
export async function withLook(request: Request, response: Response): Promise<Response> {
  const look = lookOf(request);
  if (!look || !(response.headers.get("Content-Type") ?? "").startsWith("text/html")) return response;
  const body = (await response.text()).replace('<html lang="en">', `<html lang="en"${look.mode === "dark" ? ' class="dark"' : ""} data-mode="${look.mode}" data-theme="${look.theme}">`);
  const again = new Response(body, response);
  again.headers.set("Vary", "Cookie");
  again.headers.delete("Content-Length");
  return again;
}
