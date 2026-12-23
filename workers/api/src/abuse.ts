// Writes the day counts of the signs of abuse (T-0239). What is counted and how seldom it is written is decided in
// packages/core/src/abuse.ts; this file holds what this isolate has not written yet, and the store.
import { callerId, countAbuse, type AbuseKind, type AgentPrincipal, type Tally } from "@spectral/core";
import type { Env } from "./env";
import { artifactStore } from "./store";

export const tally: Tally = new Map();

export function note(env: Env, event: { kind: AbuseKind; subject: string; account?: string; units?: number; seldom?: boolean }): Promise<void> {
  return countAbuse(tally, artifactStore(env), event, new Date());
}

/** A found key's or agent's request, and its refusal if the limit refused it. */
export async function noteCaller(env: Env, principal: AgentPrincipal, units: number, limited: boolean): Promise<void> {
  const who = { subject: callerId(principal), account: principal.account };
  await note(env, { ...who, kind: "requests", units });
  if (limited) await note(env, { ...who, kind: "limited" });
}
