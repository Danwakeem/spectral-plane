// Showing a page in the chat (R-0015, T-0092): the flag, which is asked after the caller is known (as spectral-wait),
// and the capabilities behind it. Adapter code only: the core validates, authorizes and builds the answer (AP-009),
// and the HTTP route and the MCP tools both come here, so that they answer alike.
import { previewArtifact, showArtifact, type Preview, type PublishContext, type Result, type Shown } from "@spectral/core";
import { context } from "./context";
import type { Env } from "./env";
import { isFlagEnabled } from "./flags";
import { profilesOn } from "./profile";

/** The interface of show_page. A new address whenever the interface changes, in case a chat app keeps resources. */
export const PAGE_PREVIEW_URI = "ui://speck/page-preview-1";
/** For every tool but the two that show a page: a host refuses an interface's call to it. */
export const MODEL_ONLY = { ui: { visibility: ["model"] } };

export const PREVIEW_OFF = "showing pages in the chat is switched off right now";

/** The flag for a known caller. A caller with no valid key is left to the core, which answers it as always. */
async function off(env: Env, ctx: PublishContext): Promise<boolean> {
  return ctx.principal !== null && !(await isFlagEnabled(env, "spectral-chat-preview", ctx.principal));
}

const switchedOff = (): Result<never> => ({ ok: false, error: { code: "not_found", message: PREVIEW_OFF } });

export async function showPage(input: unknown, request: Request, env: Env): Promise<Result<Shown>> {
  const ctx = await context(request, env);
  return (await off(env, ctx)) ? switchedOff() : showArtifact(input, ctx);
}

/** The preview's answer, and whether the interface's Save may call `save_comment` (R-0017 §4): the interface learns it here, never guesses. */
export type PreviewAnswer = Preview & { saveComment?: true };

/**
 * `people` is true only for the chat view's own tool (`preview_page`, visibility app): with profiles on, the answer then carries the
 * names and pictures of the page's comment authors (R-0017 §3.5). The HTTP route never asks for them: a key's holder, an agent,
 * is never given a picture. Like `saveComment`, it is asked of a caller with an account only: a house key (such as e2e, which the
 * post-deploy smoke checks against an exact list of fields) has no person to show, and its answer stays as it was.
 */
export async function previewPage(input: unknown, request: Request, env: Env, people = false): Promise<Result<PreviewAnswer>> {
  const ctx = await context(request, env);
  if (await off(env, ctx)) return switchedOff();
  if (ctx.principal === null || ctx.principal.account === undefined) return previewArtifact(input, ctx);
  const profiles = await profilesOn(env, ctx.principal);
  const result = await previewArtifact(input, profiles && people ? { ...ctx, profiles: true, people: true, authorKeySecret: env.EMAIL_MATCH_KEY ?? "" } : ctx);
  // Said only to a caller with an account (the rule the core uses to store `typed`), and only while the flag that lists the tool (mcp.ts) is on.
  return result.ok && profiles ? { ok: true, value: { ...result.value, saveComment: true } } : result;
}
