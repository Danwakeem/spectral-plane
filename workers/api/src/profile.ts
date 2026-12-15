// Profiles (R-0017, T-0100): the one answer of `whoami` that both adapters give, and the pictures of sign-in. Adapter code only:
// the display name's rules, who may set it, and what an answer holds are the core's (AP-009).
import { keepProviderPicture, whoami, type Result, type WhoAmI } from "@spectral/core";
import { context } from "./context";
import type { Env } from "./env";
import { artifactStore } from "./store";

/** `whoami` for HTTP and MCP alike: for a caller that acts for an account it adds `name`. */
export async function whoamiAnswer(request: Request, env: Env): Promise<Result<WhoAmI>> {
  const ctx = await context(request, env);
  // Only a caller that acts for an account has a name to say: a house key does not.
  return whoami(ctx.principal?.account !== undefined ? { ...ctx, profiles: true } : ctx);
}

/**
 * Keeps the picture address a provider has just given for a person it has just signed in (R-0017 §2.1). It
 * is never shown, and it is only fetched when the person presses "Use the picture". A provider that gave none, or an
 * address off its own host, leaves the identity with none. Nothing here fails a sign-in.
 */
export async function keepPicture(env: Env, provider: string, person: { subject: string; picture?: string }): Promise<void> {
  try {
    await keepProviderPicture({ provider, subject: person.subject, address: person.picture }, { store: artifactStore(env) });
  } catch {
    // The picture is a nicety: a store that did not answer must not sign anyone out.
  }
}
