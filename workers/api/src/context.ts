// What both adapters need to call the core. No validation or authorization rules here.
import { authenticate, type PublishContext } from "@spectral/core";
import type { Env } from "./env";
import { tokenLookup } from "./oauth";
import { artifactStore } from "./store";

// Worst-case JSON escaping is six bytes per html byte; anything larger cannot be valid.
export const MAX_BODY_BYTES = 6 * 1_048_576 + 65_536;

/**
 * The caller named by the bearer publish key, or by an OAuth access token where one is accepted (R-0011: /mcp on the
 * app's host), or null.
 * A request made by a web page is a request with no key (R-0003 §1.5): the network may add a
 * key to anything a session's browser sends, and a page cannot set or remove these two headers.
 * curl, Node and MCP clients send neither.
 */
export function principalOf(request: Request, env: Env) {
  // Looked up once for a request: the rate limit asks first (rate-limit.ts), the route after it. Nothing is kept between requests.
  let found = principals.get(request);
  if (!found) principals.set(request, (found = findPrincipal(request, env)));
  return found;
}

const principals = new WeakMap<Request, ReturnType<typeof findPrincipal>>();

/** The key or token a request offers, or null. */
export function bearerOf(request: Request): string | null {
  if (request.headers.has("origin") || request.headers.has("sec-fetch-site")) return null;
  return /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
}

async function findPrincipal(request: Request, env: Env) {
  const key = bearerOf(request);
  // No key has a colon, so only a value with one asks where tokens are accepted.
  const tokens = key?.includes(":") ? await tokenLookup(request, env) : undefined;
  return authenticate(key, env, (fingerprint) => artifactStore(env).findAccountKey(fingerprint), tokens);
}

export async function context(request: Request, env: Env): Promise<PublishContext> {
  return {
    principal: await principalOf(request, env),
    store: artifactStore(env),
    now: new Date(),
    viewBase: viewBase(env),
    // The opaque author keys that stand in for another person's account id in a label (R-0020 §5.4); both adapters build their context here.
    authorKeySecret: env.EMAIL_MATCH_KEY ?? "",
    // The address of a restricted page (R-0020 §7.3). Without APP_ORIGIN there is no app, and a restricted page cannot be given an address.
    ...(env.APP_ORIGIN ? { appBase: new URL(env.APP_ORIGIN) } : {}),
  };
}

/** Links are built on the configured artifact origin only, never on the request's host. */
function viewBase(env: Env): URL {
  if (!env.VIEW_BASE) throw new Error("VIEW_BASE is not configured");
  return new URL(env.VIEW_BASE);
}

/** Reads the whole body, or returns null once it exceeds the transport cap. */
export async function readBody(request: Request): Promise<string | null> {
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BODY_BYTES) return null;
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
