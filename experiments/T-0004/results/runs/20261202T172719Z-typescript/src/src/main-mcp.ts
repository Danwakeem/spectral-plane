import { serveMcp } from './mcp.ts';
import { openService } from './open-service.ts';

// stdout carries protocol messages only; everything else goes to stderr.
// A client that closes stdout must end the process quietly rather than crash it.
process.stdout.on('error', () => process.exit(1));

try {
  await serveMcp(await openService(), process.stdin, process.stdout);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
