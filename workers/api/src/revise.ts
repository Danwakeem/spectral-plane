// What both adapters call to revise: the capability behind its flag (R-0005 §10
// Task B). The flag only switches the write path off. Who may revise what is
// decided by the core, whatever the flag says.
import { reviseArtifact, type ReviseContext, type Result, type Revised } from "@spectral/core";
import type { Env } from "./env";
import { isFlagEnabled } from "./flags";

export async function revise(input: unknown, ctx: ReviseContext, env: Env): Promise<Result<Revised>> {
  // After the key: without a valid one the core answers, and PostHog is not asked.
  if (ctx.principal && !(await isFlagEnabled(env, "spectral-revise", ctx.principal))) {
    // scripts/smoke knows this message: it is the one refusal it passes over.
    return { ok: false, error: { code: "not_found", message: "updating pages is switched off right now" } };
  }
  return reviseArtifact(input, ctx);
}
