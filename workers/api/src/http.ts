import {
  createAccount,
  createAccountKey,
  revokeAccountKey,
  restoreAccount,
  suspendAccount,
  getArtifact,
  listArtifacts,
  publishArtifact,
  putBackArtifact,
  readArtifact,
  readState,
  reviseArtifact,
  setMyDefaultSpace,
  setState,
  takeDownArtifact,
  type CapabilityError,
  type ErrorCode,
  type Result,
} from "@spectral/core";
import { logEvent } from "@spectral/core/log";
import { context, readBody } from "./context";
import { recheckChats } from "./agent";
import type { Env } from "./env";
import { AMBIGUOUS_RECEIPT, isUnambiguousJson } from "./strict-json";
import { addImage } from "./images";
import { previewPage } from "./preview";
import { leaveComment, readComments, resolveComment } from "./comments";
import { whoamiAnswer } from "./profile";
import { screenshotAfterWrite } from "./screenshot";

const STATUS: Record<ErrorCode, number> = {
  invalid_request: 400,
  unauthorized: 401,
  not_found: 404,
  conflict: 409,
  taken_down_by_founder: 409,
  too_large: 413,
  limit_reached: 429,
  held: 403,
  refused: 403,
  unavailable: 503,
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
const tooLarge = () => errorResponse({ code: "too_large", message: "request body is too large" });
const respondCreated = (result: Result<unknown>) => (result.ok ? json(result.value, 201) : errorResponse(result.error));
const respond = (result: Result<unknown>) => (result.ok ? json(result.value) : errorResponse(result.error));

/** The JSON body, or null if it is over the transport cap. */
async function readInput(request: Request): Promise<{ input: unknown; text: string } | null> {
  const body = await readBody(request);
  if (body === null) return null;
  try {
    return { input: JSON.parse(body), text: body };
  } catch {
    // Left undefined: the core rejects it, after checking authorization.
    return { input: undefined, text: body };
  }
}

export async function handleHttp(request: Request, env: Env, execution?: ExecutionContext): Promise<Response> {
  const { pathname } = new URL(request.url);
  const route = `${request.method} ${pathname}`;

  if (route === "GET /healthz") {
    // The version tells the smoke test which deploy is answering.
    return json({ status: "ok", version: env.CF_VERSION_METADATA?.id });
  }

  // The key migration needs it (R-0009 §6).
  if (route === "GET /v1/whoami") return respond(await whoamiAnswer(request, env));

  // The calling key's own default space (T-0229): the body is {space}, a shared space's id or "personal". The core answers it as the MCP tool does.
  if (route === "PUT /v1/default-space") {
    const body = await readInput(request);
    if (!body) return tooLarge();
    return respond(await setMyDefaultSpace(body.input, await context(request, env)));
  }

  if (route === "GET /v1/artifacts") {
    const { searchParams } = new URL(request.url);
    const limit = searchParams.get("limit");
    const all = searchParams.get("all");
    // A query value is text; anything that is not a number is left for the core to refuse.
    return respond(
      await listArtifacts(
        {
          limit: limit === null ? undefined : /^[0-9]{1,9}$/.test(limit) ? Number(limit) : limit,
          before: searchParams.get("before") ?? undefined,
          query: searchParams.get("query") ?? undefined,
          scope: searchParams.get("scope") ?? undefined,
          space: searchParams.get("space") ?? undefined,
          // Only the founder key may name either: the core answers anyone else as an unknown route.
          accountId: searchParams.get("accountId") ?? undefined,
          all: all === null ? undefined : all === "true" ? true : all,
        },
        await context(request, env),
      ),
    );
  }

  // Accounts and personal keys: the core lets only the `founder` key in; anyone else gets "no such route".
  // Nothing here is logged: an answer to these holds a new key.
  const [, accountOf, revokedKey, standing] =
    /^\/v1\/accounts(?:\/([^/]+)(?:\/keys(?:\/([^/]+)\/revoke)?|\/(suspend|restore)))?$/.exec(pathname) ?? [];
  if (request.method === "POST" && /^\/v1\/accounts(?:\/[^/]+(?:\/keys(?:\/[^/]+\/revoke)?|\/(?:suspend|restore)))?$/.test(pathname)) {
    const ctx = await context(request, env);
    const body = await readInput(request);
    if (!body) return tooLarge();
    const fields = typeof body.input === "object" && body.input !== null ? body.input : {};
    // The address names the account and key; nothing in the body can name another.
    if (accountOf === undefined) return respondCreated(await createAccount(fields, ctx));
    if (standing === "suspend") {
      const done = await suspendAccount({ accountId: accountOf }, ctx);
      // Its open chat sockets close (T-0263).
      if (done.ok) await recheckChats(env, done.value.accountId);
      return respond(done);
    }
    if (standing === "restore") return respond(await restoreAccount({ accountId: accountOf }, ctx));
    if (revokedKey !== undefined) return respond(await revokeAccountKey({ accountId: accountOf, keyId: revokedKey }, ctx));
    return respondCreated(await createAccountKey({ ...fields, accountId: accountOf }, ctx));
  }

  if (route === "POST /v1/artifacts") {
    const ctx = await context(request, env);
    const body = await readInput(request);
    if (!body) return tooLarge();
    const result = await publishArtifact(body.input, ctx);
    if (!result.ok) return errorResponse(result.error);
    logEvent("publish", 201);
    screenshotAfterWrite(execution, env, result.value.artifactId);
    return json(result.value, 201);
  }

  // A link is a capability, so it travels in the body: request logs keep addresses.
  if (route === "POST /v1/artifacts/lookup") {
    const ctx = await context(request, env);
    const body = await readInput(request);
    return body ? respond(await getArtifact(body.input, ctx)) : tooLarge();
  }

  // Take-down and put-back (R-0005 §6.3).
  const [, hidden, hide] = /^\/v1\/artifacts\/([^/]+)\/(take-down|put-back)$/.exec(pathname) ?? [];
  if (request.method === "POST" && hidden) {
    const ctx = await context(request, env);
    const body = await readInput(request);
    if (!body) return tooLarge();
    // The address names the artifact; nothing in the body can name another.
    const fields = typeof body.input === "object" && body.input !== null ? body.input : {};
    if (hide === "take-down") {
      const result = await takeDownArtifact({ artifactId: hidden }, ctx);
      if (!result.ok) return errorResponse(result.error);
      logEvent("take_down", 201);
      return json(result.value, 201);
    }
    // A receipt that can be read two ways is refused, so that it can never show a hidden page.
    if (ctx.principal && !isUnambiguousJson(body.text)) return errorResponse(AMBIGUOUS_RECEIPT);
    const result = await putBackArtifact({ ...fields, artifactId: hidden }, ctx);
    if (!result.ok) return errorResponse(result.error);
    logEvent("put_back", 200);
    return json(result.value);
  }

  const revised = /^\/v1\/artifacts\/([^/]+)\/versions$/.exec(pathname)?.[1];
  if (request.method === "POST" && revised) {
    const ctx = await context(request, env);
    const body = await readInput(request);
    if (!body) return tooLarge();
    // The address names the artifact; nothing in the body can name another.
    const fields = typeof body.input === "object" && body.input !== null ? body.input : {};
    const result = await reviseArtifact({ ...fields, artifactId: revised }, ctx);
    if (!result.ok) return errorResponse(result.error);
    logEvent("revise", 201);
    screenshotAfterWrite(execution, env, result.value.artifactId);
    return json(result.value, 201);
  }

  const pictured = /^\/v1\/artifacts\/([^/]+)\/images$/.exec(pathname)?.[1];
  if (request.method === "POST" && pictured) {
    const ctx = await context(request, env);
    const body = await readInput(request);
    if (!body) return tooLarge();
    // The address names the artifact; nothing in the body can name another.
    const fields = typeof body.input === "object" && body.input !== null ? body.input : {};
    const result = await addImage({ ...fields, artifactId: pictured }, ctx, env);
    if (!result.ok) return errorResponse(result.error);
    logEvent("image", 201);
    return json(result.value, 201);
  }

  const [, stated, stateRead] = /^\/v1\/artifacts\/([^/]+)\/state(\/read)?$/.exec(pathname) ?? [];
  if (request.method === "POST" && stated) {
    const ctx = await context(request, env);
    const body = await readInput(request);
    if (!body) return tooLarge();
    // The address names the artifact; nothing in the body can name another.
    const fields = typeof body.input === "object" && body.input !== null ? body.input : {};
    if (stateRead) return respond(await readState({ ...fields, artifactId: stated }, ctx));
    return respond(await setState({ ...fields, artifactId: stated }, ctx));
  }

  // Comments (R-0016): the same three capabilities as the MCP tools. The address names the page and the
  // thread; nothing in the body can name another.
  const [, commented, thread, standing_] = /^\/v1\/artifacts\/([^/]+)\/comments(?:\/([^/]+)\/(resolve|reopen))?$/.exec(pathname) ?? [];
  if (commented !== undefined) {
    if (request.method === "GET" && thread === undefined) {
      const { searchParams } = new URL(request.url);
      const after = searchParams.get("afterSeq");
      return respond(
        await readComments(
          {
            artifactId: commented,
            include: searchParams.get("include") ?? undefined,
            // A query value is text; anything that is not a number is left for the core to refuse.
            afterSeq: after === null ? undefined : /^[0-9]{1,9}$/.test(after) ? Number(after) : after,
          },
          request,
          env,
        ),
      );
    }
    if (request.method === "POST") {
      const body = await readInput(request);
      if (!body) return tooLarge();
      const fields = typeof body.input === "object" && body.input !== null ? body.input : {};
      if (thread === undefined) return respondCreated(await leaveComment({ ...fields, artifactId: commented }, request, env));
      return respond(await resolveComment({ artifactId: commented, threadId: thread, resolved: standing_ === "resolve" }, request, env));
    }
  }

  // The page's html as the viewer would show it, for whoever may reach the page (the same answer as the MCP tool preview_page).
  const previewed = /^\/v1\/artifacts\/([^/]+)\/preview$/.exec(pathname)?.[1];
  if (request.method === "GET" && previewed) return respond(await previewPage({ artifactId: previewed }, request, env));

  const [, artifactId, version] = /^\/v1\/artifacts\/([^/]+)(?:\/versions\/([^/]+))?$/.exec(pathname) ?? [];
  if (request.method === "GET" && artifactId) {
    const ctx = await context(request, env);
    if (version === undefined) return respond(await getArtifact({ artifactId }, ctx));
    // A path segment is text; anything that is not a number is left for the core to refuse.
    const number = /^[1-9][0-9]*$/.test(version) ? Number(version) : version;
    return respond(await readArtifact({ artifactId, version: number }, ctx));
  }

  return notFound();
}
