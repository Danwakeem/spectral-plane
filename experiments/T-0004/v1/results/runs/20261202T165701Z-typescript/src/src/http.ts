import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { ArtifactService, CapabilityError, type ErrorCode } from "./core.js";
import type { Artifact } from "./store.js";

export const MAX_BODY_BYTES = 2 * 1024 * 1024;

const STATUS: Record<ErrorCode, number> = {
  invalid_request: 400,
  too_large: 413,
  not_found: 404,
  version_conflict: 409,
};

interface Reply {
  status: number;
  body: unknown;
}

const toJson = (a: Artifact) => ({
  id: a.id,
  version: a.version,
  title: a.title,
  html: a.html,
  created_at: a.createdAt,
  updated_at: a.updatedAt,
});

/** Reads the body, rejecting as soon as it exceeds the limit and discarding the rest. */
function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY_BYTES) return void chunks.push(chunk);
      chunks.length = 0;
      reject(new CapabilityError("too_large", "request body is too large"));
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function readJsonObject(req: IncomingMessage): Promise<Record<string, unknown>> {
  const bytes = await readBody(req);
  let value: unknown;
  try {
    // fatal: invalid UTF-8 must be rejected, not silently replaced with U+FFFD.
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new CapabilityError("invalid_request", "body must be valid UTF-8 JSON");
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new CapabilityError("invalid_request", "body must be a JSON object");
  }
  return value as Record<string, unknown>;
}

async function route(service: ArtifactService, req: IncomingMessage): Promise<Reply> {
  const path = (req.url ?? "").split("?", 1)[0]!;
  const method = req.method;
  const ok = (body: unknown, status = 200): Reply => ({ status, body });

  if (method === "GET" && path === "/healthz") return ok({ status: "ok" });

  // The `as string` / `as number` casts are safe: the core validates every value at runtime.
  if (method === "POST" && path === "/artifacts") {
    const { title, html } = await readJsonObject(req);
    return ok(toJson(await service.publishArtifact({ title: title as string, html: html as string })), 201);
  }

  const match = /^\/artifacts\/([^/]+)(?:\/(versions)(?:\/([^/]+))?)?$/.exec(path);
  if (match) {
    const [, id, versions, n] = match as unknown as [string, string, string?, string?];
    if (method === "GET" && !versions) return ok(toJson(await service.getArtifact(id)));
    if (method === "GET" && n !== undefined) {
      // Digits only: Number() alone would also accept "1e3", "0x1" and "1.0".
      return ok(toJson(await service.getArtifact(id, /^[0-9]+$/.test(n) ? Number(n) : NaN)));
    }
    if (method === "GET") {
      const list = await service.listVersions(id);
      return ok({
        id,
        versions: list.map((v) => ({ version: v.version, title: v.title, created_at: v.createdAt })),
      });
    }
    if (method === "PUT" && !versions) {
      const body = await readJsonObject(req);
      const artifact = await service.updateArtifact({
        id,
        expectedVersion: body.expected_version as number,
        html: body.html as string,
        title: body.title as string | undefined,
      });
      return ok(toJson(artifact));
    }
  }

  throw new CapabilityError("not_found", "no such route");
}

function errorReply(error: unknown): Reply {
  if (error instanceof CapabilityError) {
    const { code, message, currentVersion } = error;
    // JSON.stringify drops current_version when it is undefined.
    return { status: STATUS[code], body: { error: { code, message, current_version: currentVersion } } };
  }
  console.error(error);
  return { status: 500, body: { error: { code: "internal_error", message: "internal error" } } };
}

function send(res: ServerResponse, { status, body }: Reply): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

export function createHttpServer(service: ArtifactService): Server {
  const server = createServer((req, res) => {
    void route(service, req)
      .catch(errorReply)
      .then((reply) => {
        send(res, reply);
        req.resume(); // drain any unread body so the client can receive the response
      });
  });
  // Requests Node cannot parse never reach the handler; keep those responses JSON too.
  server.on("clientError", (_error, socket) => {
    if (!socket.writable) return void socket.destroy();
    const payload = JSON.stringify({ error: { code: "invalid_request", message: "malformed HTTP request" } });
    socket.end(
      "HTTP/1.1 400 Bad Request\r\nContent-Type: application/json\r\n" +
        `Content-Length: ${Buffer.byteLength(payload)}\r\nConnection: close\r\n\r\n${payload}`,
    );
  });
  return server;
}
