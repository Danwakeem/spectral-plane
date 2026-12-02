import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Artifact, ArtifactService } from './core.ts';
import { ArtifactError, type ErrorCode } from './errors.ts';

export const MAX_BODY_BYTES = 2 * 1024 * 1024;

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
  return createServer((req, res) => {
    handle(service, req)
      .catch((err: unknown): Reply => {
        if (err instanceof ArtifactError) return { status: STATUS[err.code], body: err.toBody() };
        if (!req.destroyed || req.complete) console.error(err);
        return { status: 500, body: { error: { code: 'internal_error', message: 'internal error' } } };
      })
      .then((reply) => send(req, res, reply))
      .catch((err: unknown) => {
        console.error(err);
        res.destroy();
      });
  });
}

function send(req: IncomingMessage, res: ServerResponse, { status, body, etag }: Reply): void {
  // Discard any unread request body so the connection stays usable.
  req.resume();
  if (etag) res.setHeader('ETag', etag);
  if (body === undefined) {
    res.writeHead(status).end();
    return;
  }
  const payload = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': payload.length });
  res.end(payload);
}

async function handle(service: ArtifactService, req: IncomingMessage): Promise<Reply> {
  const url = req.url ?? '/';
  const queryAt = url.indexOf('?');
  const path = queryAt === -1 ? url : url.slice(0, queryAt);
  const query = new URLSearchParams(queryAt === -1 ? '' : url.slice(queryAt + 1));
  const method = req.method;

  if (path === '/healthz' && method === 'GET') return { status: 200, body: { status: 'ok' } };

  if (path === '/artifacts' && method === 'POST') {
    const body = await readJsonObject(req);
    const artifact = await service.publishArtifact({ title: body.title, html: body.html });
    return withEtag(201, artifact);
  }

  const match = /^\/artifacts\/([^/]+)(\/versions(?:\/([^/]*))?)?$/.exec(path);
  if (match) {
    const [, id, versions, n] = match;
    if (versions === undefined) {
      if (method === 'GET') return conditional(req, await service.getArtifact({ id }));
      if (method === 'PUT') return update(service, req, id!);
    } else if (method === 'GET') {
      if (n === undefined) {
        const limit = single(query, 'limit');
        const page = await service.listVersions({
          id,
          // NaN makes the core reject anything that is not plain digits.
          limit: limit === undefined ? undefined : /^[0-9]+$/.test(limit) ? Number(limit) : NaN,
          cursor: single(query, 'cursor'),
        });
        return { status: 200, body: page };
      }
      const version = /^[0-9]+$/.test(n) ? toNumber(n) : NaN;
      return conditional(req, await service.getArtifact({ id, version }));
    }
  }

  throw new ArtifactError('not_found', 'no such route');
}

async function update(service: ArtifactService, req: IncomingMessage, id: string): Promise<Reply> {
  const body = await readJsonObject(req);
  const input = { id, html: body.html, title: body.title, expected_version: body.expected_version };
  service.validateUpdate(input);

  const ifMatch = req.headers['if-match'];
  let headerVersion: number | undefined;
  if (ifMatch !== undefined) {
    const tag = /^"v([1-9][0-9]*)"$/.exec(ifMatch);
    if (!tag) throw new ArtifactError('invalid_request', 'If-Match must be a single tag of the form "v<n>"');
    headerVersion = toNumber(tag[1]!);
    if (input.expected_version !== undefined && input.expected_version !== headerVersion) {
      throw new ArtifactError('invalid_request', 'If-Match and expected_version disagree');
    }
  } else if (input.expected_version === undefined) {
    throw new ArtifactError('precondition_required', 'provide If-Match or expected_version');
  }

  try {
    return withEtag(200, await service.updateArtifact({ ...input, expected_version: headerVersion ?? input.expected_version }));
  } catch (err) {
    // The same core conflict is a failed precondition when it was stated as an HTTP header.
    if (headerVersion !== undefined && err instanceof ArtifactError && err.code === 'version_conflict') {
      throw new ArtifactError('precondition_failed', err.message, err.currentVersion);
    }
    throw err;
  }
}

/** Digit strings too long for a double stay (very large) integers instead of Infinity. */
function toNumber(digits: string): number {
  return Math.min(Number(digits), Number.MAX_VALUE);
}

function etagOf(artifact: Artifact): string {
  return `"v${artifact.version}"`;
}

function withEtag(status: number, artifact: Artifact): Reply {
  return { status, body: artifact, etag: etagOf(artifact) };
}

function conditional(req: IncomingMessage, artifact: Artifact): Reply {
  const header = req.headers['if-none-match'];
  const etag = etagOf(artifact);
  // If-None-Match uses weak comparison (RFC 9110), so a W/ prefix is ignored.
  const matches = header?.split(',').some((part) => {
    const tag = part.trim();
    return tag === '*' || tag.replace(/^W\//, '') === etag;
  });
  return matches ? { status: 304, etag } : withEtag(200, artifact);
}

function single(query: URLSearchParams, name: string): string | undefined {
  const values = query.getAll(name);
  if (values.length > 1) throw new ArtifactError('invalid_request', `${name} was given more than once`);
  return values[0];
}

async function readJsonObject(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  // An oversized body is still consumed (but not kept) so the client can read the 413.
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    else chunks.length = 0;
  }
  if (size > MAX_BODY_BYTES) throw new ArtifactError('too_large', 'request body is too large');

  let value: unknown;
  try {
    // Reject invalid UTF-8 rather than silently replacing bytes in the stored html.
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new ArtifactError('invalid_request', 'request body must be valid UTF-8 JSON');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ArtifactError('invalid_request', 'request body must be a JSON object');
  }
  return value as Record<string, unknown>;
}
