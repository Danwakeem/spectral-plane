import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { checkUpdateContent } from './core.ts';
import type { Artifact, ArtifactService } from './core.ts';
import { ServiceError } from './errors.ts';
import type { ErrorCode } from './errors.ts';
import { isObject, parseJson } from './json.ts';

// Above the 2 MiB the spec allows rejecting: 1 MiB of HTML can take 6 MiB as escaped JSON.
export const MAX_BODY_BYTES = 8 * 1024 * 1024;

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

const etagOf = (version: number): string => `"v${version}"`;

const artifactReply = (status: number, artifact: Artifact): Reply => ({
  status,
  body: artifact,
  etag: etagOf(artifact.version),
});

/** Reads the whole request, discarding data past the limit so the client can read the reply. */
async function readBody(request: IncomingMessage): Promise<Buffer> {
  let chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    else chunks = [];
  }
  if (size > MAX_BODY_BYTES) throw new ServiceError('too_large', 'request body is too large');
  return Buffer.concat(chunks);
}

async function readObject(request: IncomingMessage): Promise<Record<string, unknown>> {
  const bytes = await readBody(request);
  let value: unknown;
  try {
    value = parseJson(bytes);
  } catch {
    throw new ServiceError('invalid_request', 'request body must be valid UTF-8 JSON');
  }
  if (!isObject(value)) {
    throw new ServiceError('invalid_request', 'request body must be a JSON object');
  }
  return value;
}

function conditionalReply(request: IncomingMessage, artifact: Artifact): Reply {
  const etag = etagOf(artifact.version);
  // If-None-Match uses weak comparison (RFC 9110), so a W/ prefix is ignored.
  const matches = request.headers['if-none-match']?.split(',').some((part) => {
    const tag = part.trim();
    return tag === '*' || tag.replace(/^W\//, '') === etag;
  });
  return matches ? { status: 304, etag } : artifactReply(200, artifact);
}

async function update(
  service: ArtifactService,
  request: IncomingMessage,
  id: string,
): Promise<Reply> {
  const body = await readObject(request);
  const ifMatch = request.headers['if-match'];
  let expected = body['expected_version'];

  if (ifMatch === undefined && expected === undefined) {
    checkUpdateContent(body); // validation errors come before precondition_required
    throw new ServiceError('precondition_required', 'send If-Match or expected_version');
  }
  if (ifMatch !== undefined) {
    const digits = /^"v([1-9][0-9]*)"$/.exec(ifMatch)?.[1];
    if (digits === undefined) {
      throw new ServiceError('invalid_request', 'If-Match must be a single tag of the form "v<n>"');
    }
    const fromHeader = Math.min(Number(digits), Number.MAX_SAFE_INTEGER);
    if (expected !== undefined && expected !== fromHeader) {
      throw new ServiceError('invalid_request', 'If-Match and expected_version disagree');
    }
    expected = fromHeader;
  }

  try {
    const artifact = await service.updateArtifact({
      id,
      expected_version: expected,
      html: body['html'],
      title: body['title'],
    });
    return artifactReply(200, artifact);
  } catch (error) {
    if (ifMatch !== undefined && error instanceof ServiceError && error.code === 'version_conflict') {
      throw new ServiceError(
        'precondition_failed',
        'If-Match does not match the latest version',
        error.currentVersion,
      );
    }
    throw error;
  }
}

/** A single query value; a repeated parameter is passed on as an array for the core to reject. */
function queryValue(query: URLSearchParams, name: string): string | string[] | undefined {
  const values = query.getAll(name);
  return values.length > 1 ? values : values[0];
}

async function route(service: ArtifactService, request: IncomingMessage): Promise<Reply> {
  const method = request.method;
  const url = request.url ?? '';
  const mark = url.indexOf('?');
  // The path is matched as sent: no dot-segment or percent-decoding normalisation.
  const path = mark === -1 ? url : url.slice(0, mark);
  const query = new URLSearchParams(mark === -1 ? '' : url.slice(mark + 1));

  if (path === '/healthz' && method === 'GET') return { status: 200, body: { status: 'ok' } };
  if (path === '/artifacts' && method === 'POST') {
    const body = await readObject(request);
    const artifact = await service.publishArtifact({ title: body['title'], html: body['html'] });
    return artifactReply(201, artifact);
  }

  const match = /^\/artifacts\/([^/]+)(\/versions(?:\/([^/]+))?)?$/.exec(path);
  if (match) {
    const [, id = '', versions, number] = match;
    if (versions === undefined) {
      if (method === 'GET') return conditionalReply(request, await service.getArtifact({ id }));
      if (method === 'PUT') return update(service, request, id);
    } else if (method === 'GET' && number !== undefined) {
      if (!/^[1-9][0-9]*$/.test(number)) {
        throw new ServiceError('invalid_request', 'version must be a positive integer');
      }
      const version = Math.min(Number(number), Number.MAX_SAFE_INTEGER);
      return conditionalReply(request, await service.getArtifact({ id, version }));
    } else if (method === 'GET') {
      const limit = queryValue(query, 'limit');
      const page = await service.listVersions({
        id,
        // Anything that does not look like a number is left as is for the core to reject.
        limit: typeof limit === 'string' && /^[0-9]+$/.test(limit) ? Number(limit) : limit,
        cursor: queryValue(query, 'cursor'),
      });
      return { status: 200, body: page };
    }
  }
  throw new ServiceError('not_found', 'no such resource');
}

function send(response: ServerResponse, { status, body, etag }: Reply): void {
  if (etag !== undefined) response.setHeader('ETag', etag);
  if (body === undefined) {
    response.writeHead(status).end();
    return;
  }
  const payload = Buffer.from(JSON.stringify(body));
  response
    .writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': payload.length })
    .end(payload);
}

export function createHttpServer(service: ArtifactService): Server {
  return createServer(async (request, response) => {
    let reply: Reply;
    try {
      reply = await route(service, request);
    } catch (error) {
      if (request.destroyed && !request.complete) return; // client went away mid-upload
      if (error instanceof ServiceError) {
        reply = { status: STATUS[error.code], body: error.toBody() };
      } else {
        console.error(error);
        reply = {
          status: 500,
          body: { error: { code: 'internal_error', message: 'internal error' } },
        };
      }
    }
    request.resume(); // discard any body that the route did not read
    send(response, reply);
  });
}
