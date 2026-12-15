// Profiles (R-0017, T-0100): the flag, asked after the caller is known (as spectral-comments is), and the one answer of
// `whoami` that both adapters give. Adapter code only: the display name's rules, who may set it, and what an answer holds
// are the core's (AP-009). Off, every answer is as it was before profiles existed.
import { keepProviderPicture, whoami, type AgentPrincipal, type Result, type Session, type WhoAmI } from "@spectral/core";
import { context } from "./context";
import type { Env } from "./env";
import { isFlagEnabled } from "./flags";
import { artifactStore } from "./store";

/** Whether profiles are on for this caller (`spectral-profiles`). Off whenever in doubt. */
export const profilesOn = (env: Env, principal: AgentPrincipal | null) => isFlagEnabled(env, "spectral-profiles", principal);

/** `whoami` for HTTP and MCP alike: with profiles on it adds `name`. Never behind the comments flag (the key migration needs it). */
export async function whoamiAnswer(request: Request, env: Env): Promise<Result<WhoAmI>> {
  const ctx = await context(request, env);
  // Only a caller that acts for an account has a name to say: a house key does not, and is not sent to PostHog for it.
  return whoami(ctx.principal?.account !== undefined && (await profilesOn(env, ctx.principal)) ? { ...ctx, profiles: true } : ctx);
}

/**
 * The signed-in person as the app's pages show them: with profiles off the display name is dropped, so the top bar and every
 * page are as they were. Asked for the session's own account (`user:<id>`), so the flag can be targeted at one person.
 */
export async function withProfiles(session: Session, env: Env): Promise<Session> {
  if (session.displayName === null && session.picture === null) return session;
  return (await profilesOn(env, { label: `user:${session.accountId}` })) ? session : { ...session, displayName: null, picture: null };
}

/**
 * Keeps the picture address a provider has just given for a person it has just signed in (R-0017 §2.1). Not behind the flag: it
 * is never shown, and it is only fetched when the person presses "Use the picture" (which is). A provider that gave none, or an
 * address off its own host, leaves the identity with none. Nothing here fails a sign-in.
 */
export async function keepPicture(env: Env, provider: string, person: { subject: string; picture?: string }): Promise<void> {
  try {
    await keepProviderPicture({ provider, subject: person.subject, address: person.picture }, { store: artifactStore(env) });
  } catch {
    // The picture is a nicety: a store that did not answer must not sign anyone out.
  }
}
