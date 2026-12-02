import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { CapabilityError, type ErrorCode, invalid, notFound } from "../core/errors.js";
import type { ArtifactService } from "../core/service.js";
import type { Artifact } from "../core/types.js";

// The spec allows rejecting bodies over 2 MiB. We accept more, because 1 MiB of html can
// take up to 6 MiB once JSON-escaped.
export const MAX_BODY_BYTES = 8 * 1024 * 1024;

const STATUS: Record<ErrorCode, number> = {
  invalid_request: 400,
  not_found: 404,
  version_conflict: 409,
  precondition_failed: 412,
  too_large: 413,
  precondition_required: 428,
};

export function createHttpServer(service: ArtifactService): Server {
  return createServer((req, res) => {
    handle(service, req, res).catch((error: unknown) => {
      if (error instanceof CapabilityError) {
        sendJson(res, STATUS[error.code], error.toBody());
      } else if (!req.destroyed || req.complete) {
        console.error(error);
        sendJson(res, 500, { error: { code: "internal_error", message: "internal error" } });
      }
    });
  });
}

async function handle(service: ArtifactService, req: IncomingMessage, res: ServerResponse): Promise<void> {
  // Split by hand: URL normalisation would rewrite paths such as "/artifacts/../healthz".
  const url = req.url ?? "";
  const queryStart = url.indexOf("?");
  const path = queryStart < 0 ? url : url.slice(0, queryStart);
  const query = new URLSearchParams(queryStart < 0 ? "" : url.slice(queryStart + 1));
  const method = req.method;

  if (path === "/healthz" && method === "GET") return sendJson(res, 200, { status: "ok" });

  if (path === "/artifacts" && method === "POST") {
    const body = await readJsonObject(req);
    const artifact = await service.publishArtifact({ title: body.title, html: body.html });
    return sendArtifact(res, 201, artifact);
  }

  const match = /^\/artifacts\/([^/]+)(?:\/(versions)(?:\/([^/]+))?)?$/.exec(path);
  if (match) {
    const id = match[1]!;
    const isVersions = match[2] !== undefined;
    const n = match[3];

    if (!isVersions && method === "GET") {
      return sendConditional(req, res, await service.getArtifact({ id, version: undefined }));
    }
    if (!isVersions && method === "PUT") return update(service, id, req, res);
    if (isVersions && n === undefined && method === "GET") {
      const page = await service.listVersions({
        id,
        limit: queryInteger(query, "limit"),
        cursor: queryValue(query, "cursor"),
      });
      return sendJson(res, 200, page);
    }
    if (n !== undefined && method === "GET") {
      return sendConditional(req, res, await service.getArtifact({ id, version: parseDigits(n) }));
    }
  }

  throw notFound("no such resource");
}

async function update(service: ArtifactService, id: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = await readJsonObject(req);
  const ifMatch = req.headers["if-match"];
  const fromHeader = ifMatch === undefined ? undefined : parseIfMatch(ifMatch);
  const fromBody = body.expected_version;

  if (fromHeader !== undefined && fromBody !== undefined && fromBody !== fromHeader) {
    throw invalid("If-Match and expected_version disagree");
  }
  const expected = fromHeader ?? fromBody;
  if (expected === undefined) {
    service.validateUpdateContent({ html: body.html, title: body.title });
    throw new CapabilityError("precondition_required", "send If-Match or expected_version");
  }

  try {
    const artifact = await service.updateArtifact({
      id,
      expected_version: expected,
      html: body.html,
      title: body.title,
    });
    sendArtifact(res, 200, artifact);
  } catch (error) {
    if (fromHeader !== undefined && error instanceof CapabilityError && error.code === "version_conflict") {
      throw new CapabilityError("precondition_failed", "If-Match does not match", error.currentVersion);
    }
    throw error;
  }
}

function parseIfMatch(header: string): number {
  const match = /^"v([1-9][0-9]*)"$/.exec(header);
  const version = match ? Number(match[1]) : NaN;
  if (!Number.isInteger(version)) throw invalid('If-Match must be a single strong tag such as "v3"');
  return version;
}

/** Weak comparison, as RFC 9110 prescribes for If-None-Match. */
function matchesIfNoneMatch(header: string, etag: string): boolean {
  return header.split(",").some((entry) => {
    const tag = entry.trim();
    return tag === "*" || tag === etag || tag === `W/${etag}`;
  });
}

/** A string of decimal digits as a number; anything else becomes NaN, which the core rejects. */
function parseDigits(text: string): number {
  if (!/^[0-9]+$/.test(text)) return NaN;
  // Clamp absurdly long input so that it stays an integer (and is then simply not found).
  return Math.min(Number(text), Number.MAX_SAFE_INTEGER);
}

function queryValue(query: URLSearchParams, name: string): string | string[] | undefined {
  const values = query.getAll(name);
  // A repeated parameter is passed on as an array, which the core rejects.
  return values.length > 1 ? values : values[0];
}

function queryInteger(query: URLSearchParams, name: string): number | undefined {
  const value = queryValue(query, name);
  if (value === undefined) return undefined;
  return typeof value === "string" ? parseDigits(value) : NaN;
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  // An oversized body is still drained, so the client can read the response.
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    else chunks.length = 0;
  }
  if (size > MAX_BODY_BYTES) throw new CapabilityError("too_large", "request body is too large");
  return Buffer.concat(chunks);
}

async function readJsonObject(req: IncomingMessage): Promise<Record<string, unknown>> {
  const raw = await readBody(req);
  let value: unknown;
  try {
    // Fatal decoding: silently replacing bad bytes would alter the stored html.
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
  } catch {
    throw invalid("request body must be valid UTF-8 JSON");
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw invalid("request body must be a JSON object");
  }
  return value as Record<string, unknown>;
}

function etagOf(artifact: Artifact): string {
  return `"v${artifact.version}"`;
}

function sendArtifact(res: ServerResponse, status: number, artifact: Artifact): void {
  sendJson(res, status, artifact, { ETag: etagOf(artifact) });
}

function sendConditional(req: IncomingMessage, res: ServerResponse, artifact: Artifact): void {
  const header = req.headers["if-none-match"];
  if (header !== undefined && matchesIfNoneMatch(header, etagOf(artifact))) {
    res.writeHead(304, { ETag: etagOf(artifact) }).end();
    return;
  }
  sendArtifact(res, 200, artifact);
}

function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  const payload = Buffer.from(JSON.stringify(body), "utf8");
  res.writeHead(status, { ...headers, "Content-Type": "application/json", "Content-Length": payload.length });
  res.end(payload);
}
