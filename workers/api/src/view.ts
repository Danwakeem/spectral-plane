// RPC adapter for the viewer (R-0003 §1.1). Reachable only through a service
// binding, never over HTTP. The rules are in the core (AP-009).
import { viewArtifact } from "@spectral/core";
import { logEvent } from "@spectral/core/log";
import { WorkerEntrypoint } from "cloudflare:workers";
import type { Env } from "./env";
import { artifactStore } from "./store";

export class ViewResolver extends WorkerEntrypoint<Env> {
  /** The HTML behind a link id, or null. Never log the argument (R-0003 §1.4). */
  async resolve(linkId: string): Promise<Uint8Array | null> {
    try {
      const result = await viewArtifact({ linkId }, { store: artifactStore(this.env) });
      return result.ok ? result.value.html : null;
    } catch {
      // Neither logged by the runtime nor passed to the caller with its details.
      logEvent("error", 500, "view_resolve");
      throw new Error("resolve failed");
    }
  }
}
