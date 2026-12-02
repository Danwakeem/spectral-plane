import { ArtifactService } from "./core/service.js";
import { createHttpServer } from "./http/server.js";
import { FsStorage } from "./storage/fs-storage.js";

const { PORT, DATA_DIR } = process.env;
const port = Number(PORT);
if (!DATA_DIR || !PORT || !Number.isInteger(port) || port < 0 || port > 65535) {
  console.error("PORT (a port number) and DATA_DIR must be set");
  process.exit(2);
}

const service = new ArtifactService(await FsStorage.open(DATA_DIR));
const server = createHttpServer(service);
server.on("error", (error) => {
  console.error(error.message);
  process.exit(1);
});
server.listen(port, "127.0.0.1", () => console.error(`listening on 127.0.0.1:${port}`));

// Every acknowledged write is already on disk, so there is nothing to flush on the way out.
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => process.exit(0));
