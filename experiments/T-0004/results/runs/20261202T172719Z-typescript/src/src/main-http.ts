import { createHttpServer } from './http.ts';
import { openService } from './open-service.ts';

const port = Number(process.env['PORT']);
if (!process.env['PORT'] || !Number.isInteger(port) || port < 0 || port > 65535) {
  console.error('PORT must be set to a port number');
  process.exit(1);
}

const server = createHttpServer(await openService());
server.on('error', (error) => {
  console.error(error.message);
  process.exit(1);
});
server.listen(port, '127.0.0.1', () => {
  const address = server.address();
  const bound = typeof address === 'object' && address ? address.port : port;
  console.error(`listening on http://127.0.0.1:${bound}`);
});

// Writes are durable once acknowledged, so there is nothing to flush on shutdown.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => process.exit(0));
}
