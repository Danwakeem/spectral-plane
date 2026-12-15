// RPC adapter for the viewer (R-0003 §1.1). Reachable only through a service
// binding, never over HTTP. The rules are in the core (AP-009).
import { NO_SUCH_LINK, viewArtifact, viewImage, viewPage, viewPreview, viewState, writeState, type CapabilityError, type ViewedPage } from "@spectral/core";
import { logEvent } from "@spectral/core/log";
import { WorkerEntrypoint } from "cloudflare:workers";
import type { Env } from "./env";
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

  /**
   * The page behind a link id with what its link preview needs (T-0112), or null: the same rule as `resolve`. A
   * separate method so that the viewer in production before this one, which calls `resolve`, still gets bytes. Never log the argument.
   */
  async resolvePage(linkId: string): Promise<ViewedPage | null> {
    try {
      const result = await viewPage({ linkId }, { store: artifactStore(this.env) });
      return result.ok ? result.value : null;
    } catch {
      logEvent("error", 500, "view_resolve");
      throw new Error("resolve failed");
    }
  }

  /** The screenshot of the page behind a link id (JPEG bytes), or null: it answers when `resolvePage` does and there is one. Never log the argument. */
  async resolvePreview(linkId: string): Promise<Uint8Array | null> {
    try {
      const result = await viewPreview({ linkId }, { store: artifactStore(this.env) });
      return result.ok ? result.value.bytes : null;
    } catch {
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
   * A guest's change to a slot of the page behind a link id: `body` is the request body as sent. Never log the arguments.
   */
  async writeState(linkId: string, body: Uint8Array): Promise<StateAnswer<unknown>> {
    try {
      const result = await writeState(
        { linkId, body },
        {
          store: artifactStore(this.env),
          now: new Date(),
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
