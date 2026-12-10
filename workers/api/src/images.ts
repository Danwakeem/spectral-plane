// What both adapters call to add a preview image: the capability behind its flag
// (R-0005 §10 Task E). The flag only switches adding off: reading an image has no
// flag, because a public page keeps naming it (§7.6).
import { addPreviewImage, type AddedImage, type PublishContext, type Result } from "@spectral/core";
import type { Env } from "./env";
import { isFlagEnabled } from "./flags";

export async function addImage(input: unknown, ctx: PublishContext, env: Env): Promise<Result<AddedImage>> {
  // After the key: without a valid one the core answers, and PostHog is not asked.
  if (ctx.principal && !(await isFlagEnabled(env, "spectral-preview-images", ctx.principal))) {
    // scripts/smoke knows this message: it is the one refusal it passes over.
    return { ok: false, error: { code: "not_found", message: "adding preview images is switched off right now" } };
  }
  return addPreviewImage(input, ctx);
}
