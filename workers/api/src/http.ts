import { getArtifact, publishArtifact, type CapabilityError, type ErrorCode } from "@spectral/core";
import { logEvent } from "@spectral/core/log";
import { context, principalOf, readBody } from "./context";
import type { Env } from "./env";
import { isFlagEnabled } from "./flags";

const STATUS: Record<ErrorCode, number> = {
  invalid_request: 400,
  unauthorized: 401,
  not_found: 404,
  too_large: 413,
};

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function errorResponse({ code, message }: CapabilityError): Response {
  const response = json({ error: { code, message } }, STATUS[code]);
  if (code === "unauthorized") response.headers.set("WWW-Authenticate", "Bearer");
  return response;
}

const notFound = () => errorResponse({ code: "not_found", message: "no such route" });

export async function handleHttp(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  const route = `${request.method} ${pathname}`;

  if (route === "GET /healthz") {
    // The example flag (R-0003 Task E): no key needed; a valid publish key picks the
    // flag's distinct id (its label), anything else is "guest".
    const example = await isFlagEnabled(env, "spectral-example", await principalOf(request, env));
    return json(example ? { status: "ok", example: true } : { status: "ok" });
  }

  if (route === "POST /v1/artifacts") {
    const ctx = await context(request, env);
    const body = await readBody(request);
    if (body === null) return errorResponse({ code: "too_large", message: "request body is too large" });
    let input: unknown;
    try {
      input = JSON.parse(body);
    } catch {
      // Left undefined: the core rejects it, after checking authorization.
    }
    const result = await publishArtifact(input, ctx);
    if (!result.ok) return errorResponse(result.error);
    logEvent("publish", 201);
    return json(result.value, 201);
  }

  const artifactId = /^\/v1\/artifacts\/([^/]+)$/.exec(pathname)?.[1];
  if (request.method === "GET" && artifactId) {
    const result = await getArtifact({ artifactId }, await context(request, env));
    return result.ok ? json(result.value) : errorResponse(result.error);
  }

  return notFound();
}
