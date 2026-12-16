// What both adapters call to add a picture: the capability (R-0005 §10 Task E, R-0014 §3). Making pictures small with
// the Images binding is switched on here, by `IMAGE_SHRINK` below: whenever it is off, or Images does not answer, a
// picture is stored as sent (its metadata removed, T-0139), up to 500,000 bytes. Taking a picture from an address (`imageUrl`, T-0088) is on for a
// caller with a valid key; its guards (hosts, sizes, types, no private addresses, the daily limit) are the core's.
import { addImage as addImageCapability, type AddedImage, type ImageShrinker, type PublishContext, type Result } from "@spectral/core";
import type { Env } from "./env";
import { imageFetcher } from "./fetch-image";

/**
 * The Images binding as the port (R-0014 §3): resized to fit, never enlarged, as the format asked. Every call is one
 * unique transformation. The binding's types have no `metadata` option, and in
 * production (2026-12-16) the JPEG it returned still held the photo's GPS values, so Cloudflare's default is not relied
 * on: the core strips the metadata of every JPEG this returns (`stripJpegMetadata`, T-0136) before it is stored.
 * Formats: the core asks for JPEG or PNG only; a PNG is cut down to its drawing chunks the same way
 * (`stripPngMetadata`, T-0137). A rejection of any kind (the allowance used up, the product off, an input it cannot read) leaves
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

/**
 * Whether pictures are made small with Cloudflare Images. On since T-0132, after the founder's check of 2026-12-16: the account
 * is on Images Free, whose allowance is 5,000 unique transformations a month, and past it Images refuses without charge, so the
 * picture is stored as sent. The paid plan ("Activate Cloudflare Images & Stream") is never activated without a founder decision
 * (AP-025). To turn it off, change `on` to `false` here (a one-line PR). An object only so that the tests can set it; nothing else
 * assigns to it.
 */
export const IMAGE_SHRINK = { on: true };

export async function addImage(input: unknown, ctx: PublishContext, env: Env): Promise<Result<AddedImage>> {
  const shrink = IMAGE_SHRINK.on && ctx.principal && env.IMAGES;
  const withShrinker = shrink ? { ...ctx, shrinker: imagesShrinker(env.IMAGES!) } : ctx;
  const wantsFetch = typeof input === "object" && input !== null && Object.hasOwn(input, "imageUrl");
  if (!wantsFetch || !ctx.principal) return addImageCapability(input, withShrinker);
  return addImageCapability(input, { ...withShrinker, fetcher: imageFetcher(), ownHosts: ownHosts(env) });
}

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
