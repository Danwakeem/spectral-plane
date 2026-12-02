import type { Readable, Writable } from 'node:stream';
import { DEFAULT_LIMIT, MAX_HTML_BYTES, MAX_LIMIT, MAX_TITLE_CODE_POINTS } from './core.ts';
import type { ArtifactService } from './core.ts';
import { ServiceError } from './errors.ts';
import { isObject, parseJson } from './json.ts';

export const PROTOCOL_VERSION = '2025-06-18';
// Bounds memory. Far above the largest valid message, so oversized html still gets too_large.
const MAX_LINE_BYTES = 64 * 1024 * 1024;

const id = { type: 'string', description: 'Artifact ID' };
const title = {
  type: 'string',
  description: `Title; at most ${MAX_TITLE_CODE_POINTS} characters after trimming`,
};
const html = {
  type: 'string',
  minLength: 1,
  description: `Complete HTML document; at most ${MAX_HTML_BYTES} bytes of UTF-8`,
};
const positive = { type: 'integer', minimum: 1 };

function schema(properties: Record<string, object>, required: string[]) {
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
    inputSchema: schema({ id, version: positive }, ['id']),
  },
  {
    name: 'update_artifact',
    description: 'Append a new version, only if expected_version is the current latest version.',
    inputSchema: schema({ id, expected_version: positive, html, title }, [
      'id',
      'expected_version',
      'html',
    ]),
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

type Tool = (args: Record<string, unknown>) => Promise<unknown>;
type RequestId = string | number | null;

class RpcError extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

const failure = (requestId: RequestId, code: number, message: string) => ({
  jsonrpc: '2.0',
  id: requestId,
  error: { code, message },
});

function toolResult(structuredContent: unknown, isError: boolean) {
  return {
    content: [{ type: 'text', text: JSON.stringify(structuredContent) }],
    structuredContent,
    isError,
  };
}

export function createMcpHandler(service: ArtifactService) {
  const tools = new Map<string, Tool>([
    ['publish_artifact', (args) => service.publishArtifact(args)],
    ['get_artifact', (args) => service.getArtifact(args)],
    ['update_artifact', (args) => service.updateArtifact(args)],
    ['list_versions', (args) => service.listVersions(args)],
  ]);

  async function callTool(params: Record<string, unknown>) {
    const name = params['name'];
    const tool = typeof name === 'string' ? tools.get(name) : undefined;
    if (!tool) throw new RpcError(-32602, `unknown tool: ${String(name)}`);
    const args = params['arguments'] ?? {};
    if (!isObject(args)) throw new RpcError(-32602, 'arguments must be an object');
    try {
      return toolResult(await tool(args), false);
    } catch (error) {
      if (error instanceof ServiceError) return toolResult(error.toBody(), true);
      throw error;
    }
  }

  async function dispatch(method: string, params: Record<string, unknown>): Promise<unknown> {
    switch (method) {
      case 'initialize':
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
        return callTool(params);
      default:
        throw new RpcError(-32601, `unknown method: ${method}`);
    }
  }

  /** Handles one line of input. Resolves to the response, or undefined if none is due. */
  return async function handle(line: Uint8Array): Promise<object | undefined> {
    let message: unknown;
    try {
      message = parseJson(line);
    } catch {
      return failure(null, -32700, 'parse error');
    }
    if (!isObject(message) || message['jsonrpc'] !== '2.0') {
      return failure(null, -32600, 'invalid request');
    }
    const { method, id: requestId, params = {} } = message;
    if (typeof method !== 'string') {
      // A response from the client needs no reply; anything else is malformed.
      if ('result' in message || 'error' in message) return undefined;
      return failure(null, -32600, 'invalid request');
    }
    // Notifications are never answered, and none of them require any action here.
    if (!('id' in message)) return undefined;
    if (typeof requestId !== 'string' && typeof requestId !== 'number') {
      return failure(null, -32600, 'id must be a string or number');
    }
    try {
      if (!isObject(params)) throw new RpcError(-32602, 'params must be an object');
      return { jsonrpc: '2.0', id: requestId, result: await dispatch(method, params) };
    } catch (error) {
      if (error instanceof RpcError) return failure(requestId, error.code, error.message);
      console.error(error);
      return failure(requestId, -32603, 'internal error');
    }
  };
}

/**
 * Splits on newline bytes, so multi-byte characters may straddle chunks safely.
 * Yields null in place of a line that exceeded the size limit.
 */
async function* readLines(input: Readable): AsyncGenerator<Buffer | null> {
  let parts: Buffer[] = [];
  let size = 0;
  const add = (part: Buffer) => {
    size += part.length;
    if (size <= MAX_LINE_BYTES) parts.push(part);
    else parts = [];
  };
  const take = (): Buffer | null => {
    const line = size <= MAX_LINE_BYTES ? Buffer.concat(parts) : null;
    parts = [];
    size = 0;
    return line;
  };
  for await (const chunk of input as AsyncIterable<Buffer>) {
    let start = 0;
    for (let end = chunk.indexOf(10); end !== -1; end = chunk.indexOf(10, start)) {
      add(chunk.subarray(start, end));
      yield take();
      start = end + 1;
    }
    add(chunk.subarray(start));
  }
  if (size > 0) yield take();
}

/** Serves requests one at a time, in order, until the input ends. */
export async function serveMcp(
  service: ArtifactService,
  input: Readable,
  output: Writable,
): Promise<void> {
  const handle = createMcpHandler(service);
  for await (const line of readLines(input)) {
    if (line && line.toString('latin1').trim() === '') continue;
    const response = line ? await handle(line) : failure(null, -32700, 'message too long');
    if (!response) continue;
    await new Promise<void>((resolve, reject) => {
      output.write(`${JSON.stringify(response)}\n`, (error) => (error ? reject(error) : resolve()));
    });
  }
}
