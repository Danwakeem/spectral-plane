import { errorResponse, handleLine, type Response } from './mcp.ts';
import { openServiceFromEnv } from './open.ts';

// Far above any valid message (1 MiB of html is about 6 MiB when fully escaped).
const MAX_LINE_BYTES = 16 * 1024 * 1024;

// stdout carries protocol messages only; route any stray console output to stderr.
console.log = console.info = console.debug = console.error;

// A client that has gone away cannot receive anything further.
process.stdout.on('error', () => process.exit(0));

function send(response: Response): Promise<void> {
  return new Promise((resolve) => process.stdout.write(`${JSON.stringify(response)}\n`, () => resolve()));
}

async function main(): Promise<void> {
  const service = await openServiceFromEnv();
  let parts: Buffer[] = [];
  let size = 0;

  const append = (part: Buffer) => {
    size += part.length;
    if (size <= MAX_LINE_BYTES) parts.push(part);
    else parts = [];
  };

  const finishLine = async () => {
    const tooLong = size > MAX_LINE_BYTES;
    const bytes = Buffer.concat(parts);
    parts = [];
    size = 0;
    if (tooLong) return send(errorResponse(null, -32600, 'message is too large'));
    let line: string;
    try {
      line = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return send(errorResponse(null, -32700, 'parse error: invalid UTF-8'));
    }
    if (line.trim() === '') return;
    const response = await handleLine(service, line);
    if (response) await send(response);
  };

  // Split on "\n" only: U+2028 and U+2029 may legally appear inside JSON strings.
  // Messages are handled one at a time, in order.
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    let start = 0;
    for (let end = chunk.indexOf(0x0a); end !== -1; end = chunk.indexOf(0x0a, start)) {
      append(chunk.subarray(start, end));
      await finishLine();
      start = end + 1;
    }
    append(chunk.subarray(start));
  }
  if (size > 0) await finishLine();
}

main().catch((err: unknown) => {
  console.error((err as Error).message);
  process.exitCode = 1;
});
