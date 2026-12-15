// The React app (R-0018, T-0107): a fourth kind of answer of the app's host. It serves
//   GET /next/pages         the shell: one HTML file written here, with a fresh style nonce (the policy of R-0018 §5.1)
//   GET /_app/assets/…      the built files, from Static Assets (the binding ASSETS), under their own path only
//   /_api/…                 session-only JSON routes for the screens (R-0018 §5.3)
// An adapter like http.ts and mcp.ts (AP-009): it parses, calls the same capabilities as today's handlers, and shapes the answer.
// Flag off, or the lookup failing: nothing here answers, and every one of these addresses is an unknown route, as before.
// Never reads `Authorization` for anything but to refuse a request that carries one. No CORS header, ever. Nothing is logged.
import { listMyPages, putBackMyPage, takeDownMyPage, type MyPage, type Result, type Session } from "@spectral/core";
import manifest from "../app-dist/.vite/manifest.json";
import { cookieOf, personContext, randomHex, redirect, SESSION, sessionOf } from "./app";
import type { Env } from "./env";
import { isUnambiguousJson } from "./strict-json";

/** The bytes a JSON request may have (the same bound as a form of the app). */
const MAX_JSON_BYTES = 2048;

/** The policy of the shell, and only of the shell. `nonce` is fresh for every answer and admits `<style>` elements, never script. */
export const shellPolicy = (nonce: string) =>
  `default-src 'none'; script-src 'self'; style-src 'self' 'nonce-${nonce}'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`;
export const ASSET_POLICY = "default-src 'none'";
export const JSON_POLICY = "default-src 'none'; frame-ancestors 'none'";

const COMMON = { "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };

const jsonAnswer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...COMMON, "Content-Security-Policy": JSON_POLICY, "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" },
  });
const refusal = (code: string, status: number) => jsonAnswer({ error: { code } }, status);

/** The words an answer may carry for a capability's refusal: fixed, never the request's text. */
function errorAnswer(error: { code: string }): Response {
  switch (error.code) {
    case "not_found":
      return refusal("not_found", 404);
    case "taken_down_by_founder":
      return refusal("taken_down_by_founder", 409);
    case "conflict":
      return refusal("conflict", 409);
    case "unauthorized":
      return refusal("refused", 403);
    default:
      return refusal("invalid_request", 400);
  }
}

const entry = () => manifest["index.html"];

/** The shell: no data in it at all, the hashed file names and the nonce. */
function shell(): Response {
  const nonce = randomHex();
  const built = entry();
  if (!built) throw new Error("the app is not built");
  const styles = (built.css ?? []).map((file) => `<link rel="stylesheet" href="/_app/${file}">`).join("");
  const html =
    `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<meta name="referrer" content="same-origin"><meta name="style-nonce" content="${nonce}"><title>Spectral Plane</title>${styles}` +
    `<script type="module" src="/_app/${built.file}"></script></head><body><div id="root"></div></body></html>\n`;
  return new Response(html, {
    headers: { ...COMMON, "Content-Security-Policy": shellPolicy(nonce), "Cache-Control": "no-store", "Content-Type": "text/html; charset=utf-8" },
  });
}

async function asset(request: Request, env: Env, pathname: string): Promise<Response | null> {
  const name = /^\/_app\/assets\/([A-Za-z0-9._-]{1,128})$/.exec(pathname)?.[1];
  if (!name || (request.method !== "GET" && request.method !== "HEAD") || !env.ASSETS) return null;
  const found = await env.ASSETS.fetch(new Request(new URL(`/assets/${name}`, request.url), { method: "GET" }));
  if (found.status !== 200) {
    await found.body?.cancel();
    return null;
  }
  return new Response(request.method === "HEAD" ? null : found.body, {
    headers: {
      ...COMMON,
      "Content-Security-Policy": ASSET_POLICY,
      "Cross-Origin-Resource-Policy": "same-origin",
      // The name holds a hash of the content: it never changes meaning.
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Type": found.headers.get("Content-Type") ?? "application/octet-stream",
    },
  });
}

/** The JSON body of a POST of this app, or null: the exact origin, `application/json`, a size bound, one unambiguous object. */
async function jsonBody(request: Request, env: Env): Promise<Record<string, unknown> | null> {
  if (request.headers.get("origin") !== new URL(env.APP_ORIGIN!).origin) return null;
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return null;
  if ((request.headers.get("content-type") ?? "").trim().toLowerCase() !== "application/json") return null;
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > MAX_JSON_BYTES) return null;
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_JSON_BYTES) return null;
    text += decoder.decode(chunk, { stream: true });
  }
  text += decoder.decode();
  if (!isUnambiguousJson(text)) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** What a card needs, from the core's own list. The state is one word; a key is never here (the owner's own link is the only address). */
const pageOf = (page: MyPage) => ({
  id: page.artifactId,
  title: page.title,
  version: page.versions,
  createdAt: page.createdAt,
  updatedAt: page.updatedAt,
  state: page.shown ? "published" : page.takenDownByFounder ? "removed" : "archived",
  openUrl: page.openUrl,
  putBackId: page.putBackId,
  openComments: page.openComments,
});

async function apiRoute(request: Request, env: Env, route: string, session: Session | null): Promise<Response | null> {
  const known = ["GET /_api/session", "GET /_api/pages", "POST /_api/pages/take-down", "POST /_api/pages/put-back"];
  if (!known.includes(route)) return null;
  // The cookie routes never read `Authorization`: a request that carries one is refused, whatever else it says.
  if (request.headers.has("authorization")) return refusal("refused", 403);
  const token = cookieOf(request, SESSION);
  const post = request.method === "POST";
  let body: Record<string, unknown> = {};
  if (post) {
    const parsed = await jsonBody(request, env);
    if (parsed === null) return refusal("refused", 403);
    body = parsed;
  }
  if (token === null || session === null) return refusal("unauthorized", 401);
  const context = personContext(env);
  if (route === "GET /_api/session") {
    return jsonAnswer({ name: session.displayName ?? session.name, picture: session.picture === null ? null : `/account/picture/${session.picture.id}`, csrf: session.csrf });
  }
  if (route === "GET /_api/pages") {
    const before = new URL(request.url).searchParams.get("before");
    const listed = await listMyPages({ token, ...(before === null ? {} : { before }) }, context);
    return listed.ok ? jsonAnswer({ pages: listed.value.pages.map(pageOf), next: listed.value.next }) : errorAnswer(listed.error);
  }
  const input = { token, csrf: body.csrf, artifactId: body.artifactId, takedownId: body.takedownId };
  const done: Result<unknown> = route === "POST /_api/pages/put-back" ? await putBackMyPage(input, context) : await takeDownMyPage(input, context);
  return done.ok ? jsonAnswer({ ok: true }) : errorAnswer(done.error);
}

const isNext = (pathname: string) => pathname === "/next" || pathname.startsWith("/next/");
const isApi = (pathname: string) => pathname.startsWith("/_api/");
const isAsset = (pathname: string) => pathname.startsWith("/_app/");

/**
 * Answers a request for the React app, or null: not an address of it, or not one it answers (then the caller falls
 * through to the unknown route, byte for byte as before).
 */
export async function handleReact(request: Request, env: Env): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (!isNext(pathname) && !isApi(pathname) && !isAsset(pathname)) return null;
  const session = await sessionOf(request, env);
  if (isApi(pathname)) return await apiRoute(request, env, `${request.method} ${pathname}`, session);
  if (isAsset(pathname)) return await asset(request, env, pathname);
  if (request.method !== "GET") return null;
  if (pathname === "/next" || pathname === "/next/") return redirect(session ? "/next/pages" : "/");
  if (pathname !== "/next/pages") return null;
  return session ? shell() : redirect("/");
}
