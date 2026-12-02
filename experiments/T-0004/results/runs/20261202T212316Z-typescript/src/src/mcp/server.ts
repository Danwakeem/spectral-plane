import { once } from "node:events";
import type { Readable, Writable } from "node:stream";
import { CapabilityError } from "../core/errors.js";
import type { ArtifactService } from "../core/service.js";
import { TOOLS } from "./tools.js";

export const PROTOCOL_VERSION = "2025-06-18";
// Large enough for any valid call, even with every byte of the html JSON-escaped.
export const MAX_LINE_BYTES = 16 * 1024 * 1024;

type Id = string | number;
type Response =
  | { jsonrpc: "2.0"; id: Id | null; result: unknown }
  | { jsonrpc: "2.0"; id: Id | null; error: { code: number; message: string } };

class RpcError extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

function failure(id: Id | null, code: number, message: string): Response {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Serves newline-delimited JSON-RPC, one message at a time, until the input ends. */
export async function serveMcp(service: ArtifactService, input: Readable, output: Writable): Promise<void> {
  for await (const line of readLines(input)) {
    const response =
      line === null ? failure(null, -32700, "message is too large") : await handleLine(service, line);
    if (response && !output.write(`${encode(response)}\n`)) await once(output, "drain");
  }
}

/**
 * JSON.stringify leaves U+2028 and U+2029 raw, but some line readers (Node's readline
 * among them) split on them. Escaping them is equivalent JSON.
 */
function encode(response: Response): string {
  return JSON.stringify(response).replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
}

/** Splits on "\n" only. Yields null in place of a line that exceeded the size limit. */
async function* readLines(input: Readable): AsyncGenerator<Buffer | null> {
  let parts: Buffer[] = [];
  let size = 0;
  const add = (part: Buffer) => {
    size += part.length;
    if (size <= MAX_LINE_BYTES) parts.push(part);
    else parts = [];
  };
  const take = () => {
    const line = size > MAX_LINE_BYTES ? null : Buffer.concat(parts);
    parts = [];
    size = 0;
    return line;
  };

  for await (const chunk of input as AsyncIterable<Buffer>) {
    let start = 0;
    for (let end = chunk.indexOf(0x0a); end >= 0; end = chunk.indexOf(0x0a, start)) {
      add(chunk.subarray(start, end));
      start = end + 1;
      yield take();
    }
    add(chunk.subarray(start));
  }
  if (size > 0) yield take();
}

async function handleLine(service: ArtifactService, line: Buffer): Promise<Response | null> {
  let message: unknown;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(line);
    if (text.trim() === "") return null;
    message = JSON.parse(text);
  } catch {
    return failure(null, -32700, "parse error");
  }

  if (!isObject(message) || message.jsonrpc !== "2.0") return failure(null, -32600, "invalid request");
  const { method, id, params } = message;
  // A response from the client; we never send requests, so there is nothing to match.
  if (method === undefined && ("result" in message || "error" in message)) return null;
  const validId = typeof id === "string" || typeof id === "number";
  if (typeof method !== "string") return failure(validId ? id : null, -32600, "invalid request");
  if (!("id" in message)) return null; // notification
  if (!validId) return failure(null, -32600, "id must be a string or a number");

  try {
    return { jsonrpc: "2.0", id, result: await dispatch(service, method, params) };
  } catch (error) {
    if (error instanceof RpcError) return failure(id, error.code, error.message);
    console.error(error);
    return failure(id, -32603, "internal error");
  }
}

async function dispatch(service: ArtifactService, method: string, params: unknown): Promise<unknown> {
  switch (method) {
    case "initialize":
      if (!isObject(params) || typeof params.protocolVersion !== "string") {
        throw new RpcError(-32602, "protocolVersion is required");
      }
      // Version negotiation: echo a supported version, otherwise offer the one we support.
      // With a single supported version both cases give the same answer.
      return {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "artifact-service", version: "1.0.0" },
      };
    case "ping":
      return {};
    case "tools/list":
      return { tools: TOOLS };
    case "tools/call":
      return callTool(service, params);
    default:
      throw new RpcError(-32601, `method not found: ${method}`);
  }
}

async function callTool(service: ArtifactService, params: unknown): Promise<unknown> {
  if (!isObject(params) || typeof params.name !== "string") throw new RpcError(-32602, "tool name is required");
  const args = params.arguments ?? {};
  if (!isObject(args)) throw new RpcError(-32602, "arguments must be an object");
  const tool = TOOLS.find((candidate) => candidate.name === params.name);
  if (!tool) throw new RpcError(-32602, `unknown tool: ${params.name}`);

  try {
    return toolResult(await tool.call(service, args), false);
  } catch (error) {
    if (!(error instanceof CapabilityError)) throw error;
    return toolResult(error.toBody(), true);
  }
}

function toolResult(structuredContent: object, isError: boolean) {
  return { structuredContent, content: [{ type: "text", text: JSON.stringify(structuredContent) }], isError };
}
