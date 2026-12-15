// What both adapters call to add a picture: the capability (R-0005 §10 Task E, R-0014 §3). Making pictures small with
// the Images binding is switched off here, by `IMAGE_SHRINK` below: whenever it is off, or Images does not answer, a
// picture is stored as sent, up to 500,000 bytes. Taking a picture from an address (`imageUrl`, T-0088) is on for a
// caller with a valid key; its guards (hosts, sizes, types, no private addresses, the daily limit) are the core's.
import { addImage as addImageCapability, type AddedImage, type ImageShrinker, type PublishContext, type Result } from "@spectral/core";
import type { Env } from "./env";
import { imageFetcher } from "./fetch-image";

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

/**
 * Whether pictures are made small with Cloudflare Images. Off: Images can incur a charge and waits on the founder's check of the
 * dashboard (AP-025). To turn it on, change `on` to `true` here (the `IMAGES` binding must then exist) and say so in the README.
 * An object only so that the tests of the shrinking can switch it on; nothing else assigns to it.
 */
export const IMAGE_SHRINK = { on: false };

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
