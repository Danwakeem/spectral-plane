import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env";

/**
 * Where the in-app agent's chats will live, one object per chat (FDN-111, R-0028 section 3). Empty on purpose, and
 * nothing calls it: a deploy that adds a Durable Object class cannot be rolled back across, so the class shipped
 * alone (T-0251). infra/MANUAL.md, "Durable Objects".
 */
export class AgentChat extends DurableObject<Env> {}
