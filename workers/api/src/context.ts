// What both adapters need to call the core. No validation or authorization rules here.
import { authenticate, type PublishContext } from "@spectral/core";
import type { Env } from "./env";
import { artifactStore } from "./store";

// Worst-case JSON escaping is six bytes per html byte; anything larger cannot be valid.
export const MAX_BODY_BYTES = 6 * 1_048_576 + 65_536;

/** The caller named by the bearer publish key, or null. */
export function principalOf(request: Request, env: Env) {
  const key = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
  return authenticate(key, env.PUBLISH_KEY_HASHES);
}

export async function context(request: Request, env: Env): Promise<PublishContext> {
  return {
    principal: await principalOf(request, env),
    store: artifactStore(env),
    now: new Date(),
    viewBase: viewBase(request, env),
  };
}

/** `spectral-api.<sub>.workers.dev` serves views from `spectral-view.<sub>.workers.dev` until Task D. */
function viewBase(request: Request, env: Env): URL {
  if (env.VIEW_BASE) return new URL(env.VIEW_BASE);
  const url = new URL(request.url);
  url.hostname = url.hostname.replace(/^spectral-api\./, "spectral-view.");
  return new URL(url.origin);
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

/** The only publish log line. It must never carry a view URL or link id (R-0003 §1.4). */
export function logPublished(ctx: PublishContext, artifactId: string): void {
  console.log(JSON.stringify({ event: "publish", principal: ctx.principal?.label, artifactId }));
}
