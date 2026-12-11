// RPC adapter for the viewer (R-0003 §1.1). Reachable only through a service
// binding, never over HTTP. The rules are in the core (AP-009).
import { NO_SUCH_LINK, viewArtifact, viewImage, viewState, writeState, type CapabilityError } from "@spectral/core";
import { logEvent } from "@spectral/core/log";
import { WorkerEntrypoint } from "cloudflare:workers";
import type { Env } from "./env";
import { isFlagEnabled } from "./flags";
import { artifactStore } from "./store";

/** What the viewer is told of a page's state: the value, or why not. `null` is "no such link". */
export type StateAnswer<T> = { ok: true; value: T } | { ok: false; error: CapabilityError } | null;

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

  /** A preview image by its id, or null. Never log the argument. */
  async resolveImage(imageId: string): Promise<{ contentType: string; bytes: Uint8Array } | null> {
    try {
      const result = await viewImage({ imageId }, { store: artifactStore(this.env) });
      return result.ok ? result.value : null;
    } catch {
      logEvent("error", 500, "view_resolve");
      throw new Error("resolve failed");
    }
  }

  /** The state of the page behind a link id, or null for a link that is unknown or taken down. Never log the argument. */
  async readState(linkId: string): Promise<StateAnswer<unknown>> {
    try {
      const result = await viewState({ linkId }, { store: artifactStore(this.env) });
      return stateAnswer(result);
    } catch {
      logEvent("error", 500, "view_resolve");
      throw new Error("resolve failed");
    }
  }

  /**
   * A guest's change to a slot of the page behind a link id: `body` is the request body as sent. The
   * flag is asked only after the link is known to be live, with the id `guest`, so that one switch
   * covers every guest. It fails closed. Never log the arguments.
   */
  async writeState(linkId: string, body: Uint8Array): Promise<StateAnswer<unknown>> {
    try {
      const result = await writeState(
        { linkId, body },
        {
          store: artifactStore(this.env),
          now: new Date(),
          writesEnabled: () => isFlagEnabled(this.env, "spectral-state", null),
        },
      );
      return stateAnswer(result);
    } catch {
      logEvent("error", 500, "view_resolve");
      throw new Error("resolve failed");
    }
  }
}

function stateAnswer<T>(result: { ok: true; value: T } | { ok: false; error: CapabilityError }): StateAnswer<T> {
  if (!result.ok && result.error.code === "not_found" && result.error.message === NO_SUCH_LINK) return null;
  return result;
}
