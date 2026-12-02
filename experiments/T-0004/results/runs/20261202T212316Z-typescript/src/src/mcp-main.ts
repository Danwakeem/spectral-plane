import { ArtifactService } from "./core/service.js";
import { serveMcp } from "./mcp/server.js";
import { FsStorage } from "./storage/fs-storage.js";

const { DATA_DIR } = process.env;
if (!DATA_DIR) {
  console.error("DATA_DIR must be set");
  process.exit(2);
}

// stdout carries protocol messages only.
console.log = console.info = console.debug = console.error;
// The client has gone away.
process.stdout.on("error", () => process.exit(0));

const service = new ArtifactService(await FsStorage.open(DATA_DIR));
await serveMcp(service, process.stdin, process.stdout);
