// RPC adapter for the viewer (R-0003 §1.1). Reachable only through a service
// binding, never over HTTP. The rules are in the core (AP-009).
import {
  NO_SUCH_LINK,
  viewArtifact,
  viewImage,
  viewPage,
  viewPreview,
  viewSite,
  viewSiteCardPreview,
  viewSiteHost,
  viewSiteImage,
  viewSitePage,
  viewSitePreview,
  viewSiteState,
  viewState,
  writeSiteState,
  writeState,
  type CapabilityError,
  type SiteListedPage,
  type ViewedPage,
} from "@spectral/core";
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

  // A connected domain (T-0236). Separate methods, never an extra argument to the ones above: an API that does not
  // know of domains must fail these, not answer them for the viewer's own host. `host` is the viewer's request host.

  /** The stored host name of a live domain, or null. */
  async findSite(host: string): Promise<{ hostname: string } | null> {
    return siteRead((store) => viewSiteHost({ host }, { store }), this.env);
  }

  /** A live domain's home list, or null. */
  async siteHome(host: string): Promise<{ hostname: string; pages: SiteListedPage[] } | null> {
    const site = await siteRead((store) => viewSite({ host }, { store }), this.env);
    // The owner's id stays here: the viewer has no use for it.
    return site && { hostname: site.hostname, pages: site.pages };
  }

  /** A page of a live domain, by link id or short name, or null. Never log the arguments. */
  async sitePage(host: string, page: { linkId: string } | { name: string }): Promise<ViewedPage | null> {
    return siteRead((store) => viewSitePage({ host, ...page }, { store }), this.env);
  }

  /** The screenshot of a page of a live domain, or null. */
  async sitePreview(host: string, linkId: string): Promise<Uint8Array | null> {
    const preview = await siteRead((store) => viewSitePreview({ host, linkId }, { store }), this.env);
    return preview && preview.bytes;
  }

  /** `sitePreview` for the home's cards (T-0269): by short name, or by link id where the domain lists every page (T-0289). */
  async siteNamedPreview(host: string, page: string): Promise<Uint8Array | null> {
    const preview = await siteRead((store) => viewSiteCardPreview({ host, page }, { store }), this.env);
    return preview && preview.bytes;
  }

  /** A picture of a public page of a live domain's owner, or null. */
  async siteImage(host: string, imageId: string): Promise<{ contentType: string; bytes: Uint8Array } | null> {
    return siteRead((store) => viewSiteImage({ host, imageId }, { store }), this.env);
  }

  /** `readState` on a live domain: `page` is a link id or a short name. */
  async siteReadState(host: string, page: string): Promise<StateAnswer<unknown>> {
    try {
      return stateAnswer(await viewSiteState({ host, page }, { store: artifactStore(this.env) }));
    } catch {
      logEvent("error", 500, "view_resolve");
      throw new Error("resolve failed");
    }
  }

  /** `writeState` on a live domain. Never log the arguments. */
  async siteWriteState(host: string, page: string, body: Uint8Array): Promise<StateAnswer<unknown>> {
    try {
      return stateAnswer(await writeSiteState({ host, page, body }, { store: artifactStore(this.env), now: new Date() }));
    } catch {
      logEvent("error", 500, "view_resolve");
      throw new Error("resolve failed");
    }
  }
}

/** One read for a connected domain: the value, or null. A failure is logged and passed on without its details. */
async function siteRead<T>(read: (store: ReturnType<typeof artifactStore>) => Promise<{ ok: true; value: T } | { ok: false }>, env: Env): Promise<T | null> {
  try {
    const result = await read(artifactStore(env));
    return result.ok ? result.value : null;
  } catch {
    logEvent("error", 500, "view_resolve");
    throw new Error("resolve failed");
  }
}

function stateAnswer<T>(result: { ok: true; value: T } | { ok: false; error: CapabilityError }): StateAnswer<T> {
  if (!result.ok && result.error.code === "not_found" && result.error.message === NO_SUCH_LINK) return null;
  return result;
}
