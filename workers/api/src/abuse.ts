// Writes the day counts of the signs of abuse (T-0239). What is counted and how seldom it is written is decided in
// packages/core/src/abuse.ts; this file holds what this isolate has not written yet, and the store.
import { callerId, countAbuse, type AbuseKind, type AgentPrincipal, type Tally } from "@spectral/core";
import type { Env } from "./env";
import { artifactStore } from "./store";

export const tally: Tally = new Map();

/**
 * Counts one event. The write is handed to `waitUntil`, so the answer never waits for it; a failed one is dropped by `countAbuse`.
 * Without an execution context (a test calling `fetch` by hand) it is awaited.
 */
export async function note(env: Env, ctx: ExecutionContext | undefined, event: { kind: AbuseKind; subject: string; account?: string; units?: number; seldom?: boolean }): Promise<void> {
  const written = countAbuse(tally, artifactStore(env), event, new Date());
  if (ctx) ctx.waitUntil(written);
  else await written;
}

/** A found key's or agent's requests that count (none for a waiting agent's check), and its refusal if the limit refused it. */
export async function noteCaller(env: Env, ctx: ExecutionContext | undefined, principal: AgentPrincipal, units: number, limited: boolean): Promise<void> {
  const who = { subject: callerId(principal), account: principal.account };
  if (units > 0) await note(env, ctx, { ...who, kind: "requests", units });
  if (limited) await note(env, ctx, { ...who, kind: "limited" });
}
