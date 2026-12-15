// The one shape every way to sign in has (R-0012 §3, T-0080). A provider module knows its own addresses and its own
// answers; the app's routes and the core's `signIn` know no provider by name. Another provider is one more module
// in this table.
import type { Env } from "./env";
import { github } from "./github";
import { google } from "./google";

/** What a provider vouches for. Untrusted until the core's `signIn` has checked it. */
export interface SignInPerson {
  /** The provider's own unchanging identifier for the person, as text. */
  subject: string;
  /** What the person is called there now. */
  name: string;
  /** The verified address, if the provider has one to give; `hosted`: the provider runs that mailbox and says so now. */
  email?: { address: string; hosted: boolean };
  /** The address of the person's picture at the provider, as the provider gave it. Untrusted: the core keeps it only if it is on the provider's own host. Never shown. */
  picture?: string;
}

export interface SignInProvider {
  id: "github" | "google";
  /** How the sign-in pages name it. */
  label: string;
  /** Its settings and secret exist. */
  ready(env: Env): boolean;
  /** Whether what the redirect carried as `code` is the shape of this provider's codes (checked before anything is asked of it). */
  isCode(value: string | null): value is string;
  /** Where the browser is sent first. */
  authorizeUrl(env: Env, ask: { state: string; nonce: string }): URL;
  /** Trades what the provider's redirect carried for the person, or says why not. Nothing here is logged. */
  person(env: Env, got: { code: string; nonce: string }): Promise<SignInPerson | "refused" | "unreachable">;
}

/** The routes `GET /auth/<id>` and `GET /auth/<id>/callback` are made from this table. */
export const providers: readonly SignInProvider[] = [github, google];

export const providerFor = (id: string): SignInProvider | undefined => providers.find((p) => p.id === id);
