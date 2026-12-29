// Showing a page in the chat (R-0015, T-0092): the capabilities behind the HTTP route and the MCP tools. Adapter code
// only: the core validates, authorizes and builds the answer (AP-009), and both adapters come here, so that they answer alike.
import { previewArtifact, previewState, previewWriteState, showArtifact, type GuestState, type GuestStateSet, type Preview, type Result, type Shown } from "@spectral/core";
import { context } from "./context";
import type { Env } from "./env";

/** The interface of show_page. It has stayed at this address through changes: a chat app that kept the tool list would ask for the old one. */
export const PAGE_PREVIEW_URI = "ui://speck/page-preview-1";
/** For every tool but those an interface may call: a host refuses an interface's call to it. */
export const MODEL_ONLY = { ui: { visibility: ["model"] } };

export async function showPage(input: unknown, request: Request, env: Env): Promise<Result<Shown>> {
  const ctx = await context(request, env);
  return showArtifact(input, ctx);
}

/** The preview's answer, and whether the interface's Save may call `save_comment` (R-0017 §4): the interface learns it here, never guesses. */
export type PreviewAnswer = Preview & { saveComment?: true };

/**
 * `people` is true only for the chat view's own tools (`preview_page` and `read_page`, visibility app): the answer then carries the
 * names and pictures of the page's comment authors (R-0017 §3.5). The HTTP route never asks for them: a key's holder, an agent,
 * is never given a picture. Like `saveComment`, it is asked of a caller with an account only: a house key (such as e2e, which the
 * post-deploy smoke checks against an exact list of fields) has no person to show, and its answer stays as it was.
 */
export async function previewPage(input: unknown, request: Request, env: Env, people = false): Promise<Result<PreviewAnswer>> {
  const ctx = await context(request, env);
  if (ctx.principal === null || ctx.principal.account === undefined) return previewArtifact(input, ctx);
  const result = await previewArtifact(input, people ? { ...ctx, profiles: true, people: true, authorKeySecret: env.EMAIL_MATCH_KEY ?? "" } : ctx);
  // Said only to a caller with an account (the rule the core uses to store `typed`).
  return result.ok ? { ok: true, value: { ...result.value, saveComment: true } } : result;
}

/** The shown page's saved data, for the chat view's page (T-0279). The interface's tools only: the HTTP preview route has no such option, as agents and keys read data with the state route. */
export async function previewPageState(input: unknown, request: Request, env: Env): Promise<Result<GuestState>> {
  return previewState(input, await context(request, env));
}

/** One change to the shown page's saved data, from the chat view's page (T-0280). The interface's tool only, like the read above. */
export async function previewPageWrite(input: unknown, request: Request, env: Env): Promise<Result<GuestStateSet>> {
  return previewWriteState(input, await context(request, env));
}
