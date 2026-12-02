import type { Readable, Writable } from 'node:stream';
import { DEFAULT_LIMIT, MAX_LIMIT, type ArtifactService } from './core.ts';
import { ServiceError } from './errors.ts';

const PROTOCOL_VERSION = '2025-06-18';
const MAX_LINE_BYTES = 16 * 1024 * 1024;

type Json = Record<string, unknown>;
type RequestId = string | number | null;

const id = { type: 'string', description: 'Artifact ID' };
const title = { type: 'string', description: 'Title: 1 to 200 characters after trimming' };
const html = { type: 'string', minLength: 1, description: 'HTML document, at most 1048576 UTF-8 bytes' };
const positive = { type: 'integer', minimum: 1 };

interface Tool {
  description: string;
  properties: Json;
  required: string[];
  run(service: ArtifactService, args: Json): Promise<object>;
}

const TOOLS = new Map<string, Tool>([
  ['publish_artifact', {
    description: 'Publish a new HTML artifact as version 1.',
    properties: { title, html },
    required: ['title', 'html'],
    run: (service, a) => service.publishArtifact(a.title as string, a.html as string),
  }],
  ['get_artifact', {
    description: 'Get the latest version of an artifact, or a specific version.',
    properties: { id, version: positive },
    required: ['id'],
    run: (service, a) => service.getArtifact(a.id as string, a.version as number | undefined),
  }],
  ['update_artifact', {
    description: 'Append a new version. Succeeds only if expected_version is the latest version.',
    properties: { id, expected_version: positive, html, title },
    required: ['id', 'expected_version', 'html'],
    run: (service, a) =>
      service.updateArtifact(
        a.id as string,
        a.expected_version as number,
        a.html as string,
        a.title as string | undefined,
      ),
  }],
  ['list_versions', {
    description: 'List version summaries of an artifact, oldest first.',
    properties: {
      id,
      limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, default: DEFAULT_LIMIT },
      cursor: { type: 'string', description: 'next_cursor from the previous page' },
    },
    required: ['id'],
    run: (service, a) =>
      service.listVersions(
        a.id as string,
        a.limit as number | undefined,
        a.cursor as string | undefined,
      ),
  }],
]);

class RpcError extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

/** Serves newline-delimited JSON-RPC until `input` ends. Requests are handled in order. */
export async function serveMcp(service: ArtifactService, input: Readable, output: Writable) {
  for await (const line of readLines(input)) {
    const reply = await handleLine(service, line);
    if (reply) {
      await new Promise<void>((resolve, reject) => {
        output.write(`${JSON.stringify(reply)}\n`, (error) => (error ? reject(error) : resolve()));
      });
    }
  }
}

/** Yields each line as bytes, or null for a line too long to buffer. */
async function* readLines(input: Readable): AsyncGenerator<Buffer | null> {
  let parts: Buffer[] = [];
  let size = 0;
  const take = () => {
    const line = size > MAX_LINE_BYTES ? null : Buffer.concat(parts);
    parts = [];
    size = 0;
    return line;
  };
  const add = (part: Buffer) => {
    size += part.length;
    if (size > MAX_LINE_BYTES) parts = [];
    else parts.push(part);
  };
  for await (const chunk of input as AsyncIterable<Buffer>) {
    let start = 0;
    for (let end = chunk.indexOf(0x0a); end >= 0; end = chunk.indexOf(0x0a, start)) {
      add(chunk.subarray(start, end));
      yield take();
      start = end + 1;
    }
    add(chunk.subarray(start));
  }
  if (size > 0) yield take();
}

async function handleLine(service: ArtifactService, line: Buffer | null): Promise<Json | null> {
  if (line === null) return failure(null, -32600, 'message is too large');
  let message: unknown;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(line);
    if (text.trim() === '') return null;
    message = JSON.parse(text);
  } catch {
    return failure(null, -32700, 'parse error');
  }
  if (!isObject(message) || message.jsonrpc !== '2.0') {
    return failure(null, -32600, 'invalid request');
  }
  const { method, id: requestId, params } = message;
  // A response from the client. This server sends no requests, so there is nothing to match.
  if (method === undefined && ('result' in message || 'error' in message)) return null;
  if (typeof method !== 'string') return failure(null, -32600, 'invalid request');
  if (!('id' in message)) return null; // notification
  if (typeof requestId !== 'string' && typeof requestId !== 'number') {
    return failure(null, -32600, 'id must be a string or number');
  }

  try {
    return { jsonrpc: '2.0', id: requestId, result: await dispatch(service, method, params) };
  } catch (error) {
    if (error instanceof RpcError) return failure(requestId, error.code, error.message);
    console.error(error);
    return failure(requestId, -32603, 'internal error');
  }
}

async function dispatch(service: ArtifactService, method: string, params: unknown): Promise<object> {
  switch (method) {
    case 'initialize':
      // The spec's negotiation: echo a supported version, otherwise offer our own.
      // With a single supported version both cases give the same answer.
      return {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'artifact-service', version: '1.0.0' },
      };
    case 'ping':
      return {};
    case 'tools/list':
      return {
        tools: [...TOOLS].map(([name, tool]) => ({
          name,
          description: tool.description,
          inputSchema: { type: 'object', properties: tool.properties, required: tool.required },
        })),
      };
    case 'tools/call':
      return callTool(service, params);
    default:
      throw new RpcError(-32601, `method not found: ${method}`);
  }
}

async function callTool(service: ArtifactService, params: unknown): Promise<object> {
  if (!isObject(params) || typeof params.name !== 'string') {
    throw new RpcError(-32602, 'params.name is required');
  }
  const tool = TOOLS.get(params.name);
  if (!tool) throw new RpcError(-32602, `unknown tool: ${params.name}`);
  const args = params.arguments === undefined ? {} : params.arguments;
  if (!isObject(args)) throw new RpcError(-32602, 'params.arguments must be an object');

  try {
    return toolResult(await tool.run(service, args), false);
  } catch (error) {
    if (error instanceof ServiceError) return toolResult(error.toBody(), true);
    throw error;
  }
}

function toolResult(structuredContent: object, isError: boolean) {
  return {
    structuredContent,
    content: [{ type: 'text', text: JSON.stringify(structuredContent) }],
    isError,
  };
}

function failure(requestId: RequestId, code: number, message: string): Json {
  return { jsonrpc: '2.0', id: requestId, error: { code, message } };
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
