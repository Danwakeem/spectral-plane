import { ArtifactService } from "./core.js";
import { createHttpServer } from "./http.js";
import { InMemoryArtifactStore } from "./store.js";

const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("PORT must be set to a port number (1-65535)");
  process.exit(1);
}

createHttpServer(new ArtifactService(new InMemoryArtifactStore())).listen(port, "127.0.0.1", () => {
  console.log(`listening on http://127.0.0.1:${port}`);
});
