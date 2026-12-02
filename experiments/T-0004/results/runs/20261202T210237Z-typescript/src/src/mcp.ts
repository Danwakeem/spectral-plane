import { DEFAULT_LIMIT, MAX_LIMIT, type ArtifactService } from './core.ts';
import { ArtifactError } from './errors.ts';

export const PROTOCOL_VERSION = '2025-06-18';

type Json = Record<string, unknown>;
type RequestId = string | number;

export type Response =
  | { jsonrpc: '2.0'; id: RequestId; result: unknown }
  | { jsonrpc: '2.0'; id: RequestId | null; error: { code: number; message: string } };

const id = { type: 'string', description: 'Artifact ID' };
const title = { type: 'string', description: 'Title, 1 to 200 characters after trimming' };
const html = { type: 'string', minLength: 1, description: 'Complete HTML document, at most 1048576 UTF-8 bytes' };
const versionNumber = { type: 'integer', minimum: 1 };

function schema(properties: Json, required: string[]): Json {
  return { type: 'object', properties, required };
}

const TOOLS = [
  {
    name: 'publish_artifact',
    description: 'Publish a new HTML artifact as version 1.',
    inputSchema: schema({ title, html }, ['title', 'html']),
  },
  {
    name: 'get_artifact',
    description: 'Get the latest version of an artifact, or a specific version.',
    inputSchema: schema({ id, version: versionNumber }, ['id']),
  },
  {
    name: 'update_artifact',
    description: 'Append a new version, only if expected_version is the current latest version.',
    inputSchema: schema({ id, expected_version: versionNumber, html, title }, ['id', 'expected_version', 'html']),
  },
  {
    name: 'list_versions',
    description: 'List version summaries of an artifact, oldest first.',
    inputSchema: schema(
      {
        id,
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, default: DEFAULT_LIMIT },
        cursor: { type: 'string', description: 'next_cursor from a previous page' },
      },
      ['id'],
    ),
  },
];

const CALLS = new Map<string, (service: ArtifactService, args: Json) => Promise<unknown>>([
  ['publish_artifact', (s, a) => s.publishArtifact({ title: a.title, html: a.html })],
  ['get_artifact', (s, a) => s.getArtifact({ id: a.id, version: a.version })],
  [
    'update_artifact',
    (s, a) => s.updateArtifact({ id: a.id, expected_version: a.expected_version, html: a.html, title: a.title }),
  ],
  ['list_versions', (s, a) => s.listVersions({ id: a.id, limit: a.limit, cursor: a.cursor })],
]);

class RpcError extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

export function errorResponse(requestId: RequestId | null, code: number, message: string): Response {
  return { jsonrpc: '2.0', id: requestId, error: { code, message } };
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Handles one line of input. Resolves null when nothing must be sent back. */
export async function handleLine(service: ArtifactService, line: string): Promise<Response | null> {
  let message: unknown;
  try {
    message = JSON.parse(line);
  } catch {
    return errorResponse(null, -32700, 'parse error');
  }
  if (!isObject(message) || message.jsonrpc !== '2.0') return errorResponse(null, -32600, 'invalid request');

  const { method, id: requestId } = message;
  if (typeof method !== 'string') {
    // A response from the client; this server sends no requests, so ignore it.
    if ('result' in message || 'error' in message) return null;
    return errorResponse(null, -32600, 'invalid request');
  }
  if (!('id' in message)) return null; // notification
  if (typeof requestId !== 'string' && typeof requestId !== 'number') {
    return errorResponse(null, -32600, 'id must be a string or number');
  }

  try {
    return { jsonrpc: '2.0', id: requestId, result: await dispatch(service, method, message.params) };
  } catch (err) {
    if (err instanceof RpcError) return errorResponse(requestId, err.code, err.message);
    console.error(err);
    return errorResponse(requestId, -32603, 'internal error');
  }
}

async function dispatch(service: ArtifactService, method: string, params: unknown = {}): Promise<unknown> {
  switch (method) {
    case 'initialize':
      if (!isObject(params) || typeof params.protocolVersion !== 'string') {
        throw new RpcError(-32602, 'initialize requires protocolVersion');
      }
      // MCP negotiation: echo a supported version, otherwise offer ours. We have only one.
      return {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'artifact-service', version: '1.0.0' },
      };
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: TOOLS };
    case 'tools/call':
      return callTool(service, params);
    default:
      throw new RpcError(-32601, `method not found: ${method}`);
  }
}

async function callTool(service: ArtifactService, params: unknown): Promise<unknown> {
  if (!isObject(params) || typeof params.name !== 'string') throw new RpcError(-32602, 'tool name is required');
  const call = CALLS.get(params.name);
  if (!call) throw new RpcError(-32602, `unknown tool: ${params.name}`);
  const args = params.arguments ?? {};
  if (!isObject(args)) throw new RpcError(-32602, 'arguments must be an object');

  try {
    return toolResult(await call(service, args), false);
  } catch (err) {
    if (err instanceof ArtifactError) return toolResult(err.toBody(), true);
    throw err;
  }
}

function toolResult(structuredContent: unknown, isError: boolean): unknown {
  return { structuredContent, content: [{ type: 'text', text: JSON.stringify(structuredContent) }], isError };
}
