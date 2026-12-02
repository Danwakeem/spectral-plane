import type { AddressInfo } from 'node:net';
import { createHttpServer } from './http.ts';
import { openServiceFromEnv } from './open-service.ts';

async function main() {
  const port = process.env.PORT;
  if (!port || !/^[0-9]+$/.test(port)) throw new Error('PORT must be set to a port number');
  const server = createHttpServer(await openServiceFromEnv());
  server.on('error', fail);
  server.listen(Number(port), '127.0.0.1', () => {
    console.error(`listening on http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  });
  // Writes are atomic, so there is nothing to flush on the way out.
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(0));
}

function fail(error: unknown) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

main().catch(fail);
