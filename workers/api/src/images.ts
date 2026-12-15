// What both adapters call to add a picture: the capability behind its flags (R-0005 §10 Task E, R-0014 §3).
// `spectral-preview-images` only switches adding off: reading an image has no flag, because a public page keeps
// naming it (§7.6). `spectral-image-shrink` only switches making pictures small on: off, or whenever Images does not
// answer, a picture is stored as sent, up to 500,000 bytes, as before. `spectral-image-fetch` only switches on taking
// a picture from an address (`imageUrl`, T-0088): off, the core refuses it and base64 is unaffected.
import { addImage as addImageCapability, type AddedImage, type ImageShrinker, type PublishContext, type Result } from "@spectral/core";
import type { Env } from "./env";
import { imageFetcher } from "./fetch-image";
import { isFlagEnabled } from "./flags";

/**
 * The Images binding as the port (R-0014 §3): resized to fit, never enlarged, as the format asked. Every call is one
 * unique transformation. Nothing here sets a metadata option: Cloudflare's default for a transformation keeps only
 * C2PA data and the EXIF copyright tag and discards the rest, GPS included (read: images/optimization/features,
 * `metadata`). A rejection of any kind (the allowance used up, the product off, an input it cannot read) leaves
 * the caller to apply today's rule. No timer is set here: see the result's proposals.
 */
export function imagesShrinker(images: ImagesBinding): ImageShrinker {
  return {
    async shrink(bytes, { format, maxSide, quality }) {
      const output = await images
        .input(new Blob([bytes]).stream())
        .transform({ width: maxSide, height: maxSide, fit: "scale-down" })
        // `background` flattens transparency, which a JPEG cannot hold, onto white.
        .output(format === "image/jpeg" ? { format, quality, background: "#ffffff" } : { format });
      return new Uint8Array(await output.response().arrayBuffer());
    },
  };
}

export async function addImage(input: unknown, ctx: PublishContext, env: Env): Promise<Result<AddedImage>> {
  // After the key: without a valid one the core answers, and PostHog is not asked.
  if (ctx.principal && !(await isFlagEnabled(env, "spectral-preview-images", ctx.principal))) {
    // scripts/smoke knows this message: it is the one refusal it passes over.
    return { ok: false, error: { code: "not_found", message: "adding preview images is switched off right now" } };
  }
  const shrink = ctx.principal && env.IMAGES && (await isFlagEnabled(env, "spectral-image-shrink", ctx.principal));
  const withShrinker = shrink ? { ...ctx, shrinker: imagesShrinker(env.IMAGES!) } : ctx;
  // Asked only for a call that names an address, so that the others cost no flag lookup.
  const wantsFetch = typeof input === "object" && input !== null && Object.hasOwn(input, "imageUrl");
  if (!wantsFetch || !ctx.principal || !(await imageFetchEnabled(env, ctx.principal))) return addImageCapability(input, withShrinker);
  return addImageCapability(input, { ...withShrinker, fetcher: imageFetcher(), ownHosts: ownHosts(env) });
}

/** Whether `spectral-image-fetch` is on for this caller. Off by default and whenever PostHog does not answer. */
export const imageFetchEnabled = (env: Env, principal: NonNullable<PublishContext["principal"]>) =>
  isFlagEnabled(env, "spectral-image-fetch", principal);

/** The hosts our own configuration names: the artifact origin and the app's. The core adds `speck.page` and `workers.dev`. */
function ownHosts(env: Env): string[] {
  return [env.VIEW_BASE, env.APP_ORIGIN].flatMap((origin) => {
    try {
      return origin ? [new URL(origin).hostname] : [];
    } catch {
      return [];
    }
  });
}
