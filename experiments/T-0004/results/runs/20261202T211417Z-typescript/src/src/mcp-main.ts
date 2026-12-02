import { serveMcp } from './mcp.ts';
import { openServiceFromEnv } from './open-service.ts';

function fail(error: unknown) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

// stdout carries protocol messages only; all diagnostics go to stderr.
process.stdout.on('error', fail);
openServiceFromEnv()
  .then((service) => serveMcp(service, process.stdin, process.stdout))
  .catch(fail);
