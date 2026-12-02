import { createServer, STATUS_CODES, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Artifact, ArtifactService } from './core.ts';
import { ServiceError, type ErrorCode } from './errors.ts';

/**
 * Large enough for the biggest valid HTML even when every byte is written as a six-byte
 * JSON escape (6 MiB), so that valid input is never refused for its encoding.
 */
const MAX_BODY_BYTES = 8 * 1024 * 1024;

const STATUS: Record<ErrorCode, number> = {
  invalid_request: 400,
  not_found: 404,
  version_conflict: 409,
  precondition_failed: 412,
  too_large: 413,
  precondition_required: 428,
};

interface Reply {
  status: number;
  body?: unknown;
  etag?: string;
}

export function createHttpServer(service: ArtifactService): Server {
  const server = createServer((request, response) => {
    void respond(service, request, response);
  });
  // Requests Node cannot parse never reach the handler; keep their errors JSON too.
  server.on('clientError', (_error, socket) => {
    if (!socket.writable) return void socket.destroy();
    const body = JSON.stringify(new ServiceError('invalid_request', 'malformed HTTP request').toBody());
    socket.end(
      `HTTP/1.1 400 ${STATUS_CODES[400]}\r\nContent-Type: application/json\r\n` +
        `Content-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`,
    );
  });
  return server;
}

async function respond(service: ArtifactService, request: IncomingMessage, response: ServerResponse) {
  let reply: Reply;
  try {
    reply = await route(service, request);
  } catch (error) {
    if (error instanceof ServiceError) {
      reply = { status: STATUS[error.code], body: error.toBody() };
    } else if (request.destroyed && !request.complete) {
      return; // the client went away mid-request
    } else {
      console.error(error);
      reply = { status: 500, body: { error: { code: 'internal_error', message: 'internal error' } } };
    }
  }

  if (reply.etag) response.setHeader('ETag', reply.etag);
  if (reply.body === undefined) {
    response.writeHead(reply.status).end();
  } else {
    const body = Buffer.from(JSON.stringify(reply.body));
    response
      .writeHead(reply.status, { 'Content-Type': 'application/json', 'Content-Length': body.length })
      .end(body);
  }
  request.resume(); // discard any unread body so the connection stays usable
}

async function route(service: ArtifactService, request: IncomingMessage): Promise<Reply> {
  const url = request.url ?? '';
  const queryStart = url.indexOf('?');
  const path = queryStart < 0 ? url : url.slice(0, queryStart);
  const query = new URLSearchParams(queryStart < 0 ? '' : url.slice(queryStart + 1));
  const method = request.method;

  if (path === '/healthz' && method === 'GET') return { status: 200, body: { status: 'ok' } };
  if (path === '/artifacts' && method === 'POST') {
    const body = await readJsonObject(request);
    const created = await service.publishArtifact(body.title as string, body.html as string);
    return artifactReply(201, created);
  }

  const match = /^\/artifacts\/([^/]+)(?:\/(versions)(?:\/([^/]+))?)?$/.exec(path);
  if (match) {
    const [, id = '', versions, number] = match;
    if (!versions) {
      if (method === 'GET') return conditionalGet(request, await service.getArtifact(id));
      if (method === 'PUT') return update(service, id, request);
    } else if (method === 'GET') {
      if (number !== undefined) {
        return conditionalGet(request, await service.getArtifact(id, versionNumber(number)));
      }
      const limit = queryValue(query, 'limit');
      const page = await service.listVersions(
        id,
        limit === undefined ? undefined : decimal(limit),
        queryValue(query, 'cursor'),
      );
      return { status: 200, body: page };
    }
  }
  throw new ServiceError('not_found', 'no such resource');
}

async function update(service: ArtifactService, id: string, request: IncomingMessage): Promise<Reply> {
  const body = await readJsonObject(request);
  const html = body.html as string;
  const title = body.title as string | undefined;
  const fromBody = body.expected_version as number | undefined;

  const ifMatch = request.headers['if-match'];
  let fromHeader: number | undefined;
  if (ifMatch !== undefined) {
    const tag = /^"v([1-9][0-9]*)"$/.exec(ifMatch);
    if (!tag) throw new ServiceError('invalid_request', 'If-Match must be a single tag "v<n>"');
    fromHeader = Number(tag[1]);
    if (fromBody !== undefined && fromBody !== fromHeader) {
      throw new ServiceError('invalid_request', 'If-Match and expected_version disagree');
    }
  }

  const expected = fromHeader ?? fromBody;
  if (expected === undefined) {
    service.checkRevision(html, title); // validation errors take precedence
    throw new ServiceError('precondition_required', 'send If-Match or expected_version');
  }

  try {
    return artifactReply(200, await service.updateArtifact(id, expected, html, title));
  } catch (error) {
    if (fromHeader !== undefined && error instanceof ServiceError && error.code === 'version_conflict') {
      throw new ServiceError('precondition_failed', error.message, error.currentVersion);
    }
    throw error;
  }
}

function etagOf(artifact: Artifact): string {
  return `"v${artifact.version}"`;
}

function artifactReply(status: number, artifact: Artifact): Reply {
  return { status, body: artifact, etag: etagOf(artifact) };
}

function conditionalGet(request: IncomingMessage, artifact: Artifact): Reply {
  const header = request.headers['if-none-match'];
  const etag = etagOf(artifact);
  if (header !== undefined) {
    // If-None-Match uses weak comparison (RFC 9110), so a W/ prefix is ignored.
    const tags: string[] = header.match(/"[^"]*"/g) ?? [];
    if (header.trim() === '*' || tags.includes(etag)) return { status: 304, etag };
  }
  return artifactReply(200, artifact);
}

/** NaN for anything but plain digits, which the core then rejects. */
function decimal(text: string): number {
  return /^[0-9]+$/.test(text) ? Number(text) : NaN;
}

/** A huge but well-formed number is clamped: it names a version that does not exist. */
function versionNumber(text: string): number {
  return Math.min(decimal(text), Number.MAX_SAFE_INTEGER);
}

function queryValue(query: URLSearchParams, name: string): string | undefined {
  const values = query.getAll(name);
  if (values.length > 1) throw new ServiceError('invalid_request', `${name} given more than once`);
  return values[0];
}

async function readJsonObject(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  // An oversized body is still consumed, so the client can read the response.
  for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    else chunks.length = 0;
  }
  if (size > MAX_BODY_BYTES) throw new ServiceError('too_large', 'request body is too large');

  let value: unknown;
  try {
    // fatal: invalid UTF-8 must be refused, not silently replaced in the stored HTML.
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new ServiceError('invalid_request', 'body must be valid UTF-8 JSON');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ServiceError('invalid_request', 'body must be a JSON object');
  }
  return value as Record<string, unknown>;
}
