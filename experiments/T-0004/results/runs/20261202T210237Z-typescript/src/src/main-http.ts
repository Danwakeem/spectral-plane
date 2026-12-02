import { createHttpServer } from './http.ts';
import { openServiceFromEnv } from './open.ts';

try {
  const port = Number(process.env.PORT);
  if (!/^[0-9]+$/.test(process.env.PORT ?? '') || port > 65535) {
    throw new Error('PORT environment variable must be a port number');
  }
  const server = createHttpServer(await openServiceFromEnv());
  server.on('error', (err) => {
    console.error(err.message);
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => console.error(`listening on 127.0.0.1:${port}`));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      server.close(() => process.exit(0));
      server.closeIdleConnections();
      setTimeout(() => process.exit(0), 2000).unref();
    });
  }
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
