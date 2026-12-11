// What both adapters call to change a page's state: the capability behind its flag (R-0007 §9,
// Task S1). The flag only switches the write path off. Who may change what, and what a value
// may be, is decided by the core, whatever the flag says. Reading state has no flag.
import { setState, type ReviseContext, type Result, type StateSet } from "@spectral/core";
import type { Env } from "./env";
import { isFlagEnabled } from "./flags";

export async function changeState(input: unknown, ctx: ReviseContext, env: Env): Promise<Result<StateSet>> {
  // After the key: without a valid one the core answers, and PostHog is not asked.
  if (ctx.principal && !(await isFlagEnabled(env, "spectral-state", ctx.principal))) {
    // scripts/smoke knows this message: it is the one refusal it passes over.
    return { ok: false, error: { code: "not_found", message: "page state is switched off right now" } };
  }
  return setState(input, ctx);
}
