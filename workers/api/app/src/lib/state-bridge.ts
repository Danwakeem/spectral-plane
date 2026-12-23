// The page's saved data, inside the app's frame (T-0157). The frame has no network and holds no cookie, token or key: its own `fetch` of a state
// address is turned into a message, and the app answers it here with the person's own session. Only these two routes are ever called, always for the
// page the app is showing: the message names no page, route or method of the app, only what the page asked for, and it is checked before anything is sent.
import { getSession, stateAnswer } from "@/lib/api";
import type { StateAskCounter } from "@/lib/state-limit";

/** The most bytes of a write the viewer takes (MAX_STATE_BODY_BYTES) and of one value (MAX_STATE_VALUE_BYTES). */
const MAX_BODY_BYTES = 4096;
const MAX_VALUE_BYTES = 2048;
const bytes = (text: string) => new TextEncoder().encode(text).byteLength;

export interface StateAsk {
  id: number;
  method: "GET" | "HEAD" | "POST";
  body: string | null;
}
export interface StateReply {
  id: number;
  status: number;
  body: string | null;
}

/** The ask a frame sent, or null if it is not exactly one: a whole number, one of three methods, and a body only for a POST, as text. */
export function acceptStateAsk(raw: unknown): StateAsk | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { id, method, body } = raw as Record<string, unknown>;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) return null;
  if (method === "POST") return typeof body === "string" ? { id, method, body } : null;
  if (method === "GET" || method === "HEAD") return body === null ? { id, method, body: null } : null;
  return null;
}

const failure = (id: number, status: number, code: string, message: string): StateReply => ({ id, status, body: JSON.stringify({ error: { code, message } }) });

/** Whether an answer shows that the page has saved data (T-0252): a read with a slot in it, or a change that was saved. The body is our own server's. */
export function showsSavedData(ask: StateAsk, reply: StateReply): boolean {
  if (reply.status !== 200 || ask.method === "HEAD") return false;
  if (ask.method === "POST") return true;
  try {
    return Object.keys((JSON.parse(reply.body ?? "") as { slots?: object }).slots ?? {}).length > 0;
  } catch {
    return false;
  }
}

/** The answer to one ask for the page `artifactId`, in the status and shape /s/ gives. An ask over the page view's limit is refused here, with no request (T-0206). */
export async function answerStateAsk(artifactId: string, ask: StateAsk, counter: StateAskCounter): Promise<StateReply> {
  if (!counter.allow(performance.now())) return failure(ask.id, 429, "rate_limited", "this page asked for its data too often; wait a moment and try again");
  if (ask.method !== "POST") {
    const read = await stateAnswer(`/_api/pages/${artifactId}/state`, null);
    return { id: ask.id, status: read.status, body: ask.method === "HEAD" ? null : read.body };
  }
  const text = ask.body ?? "";
  if (bytes(text) > MAX_BODY_BYTES) return failure(ask.id, 413, "too_large", `the body must be at most ${MAX_BODY_BYTES} bytes`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return failure(ask.id, 400, "invalid_request", 'the body must be JSON text: {"key": …, "value": …, "baseSeq": …}');
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed) || !Object.hasOwn(parsed, "value")) {
    return failure(ask.id, 400, "invalid_request", 'the body must be JSON text: {"key": …, "value": …, "baseSeq": …}');
  }
  const { key, baseSeq, value } = parsed as Record<string, unknown>;
  if (typeof key !== "string" || key.length > 64 || typeof baseSeq !== "number" || !Number.isSafeInteger(baseSeq) || baseSeq < 0) {
    return failure(ask.id, 400, "invalid_request", "key must be text and baseSeq a whole number, 0 or more");
  }
  const valueJson = JSON.stringify(value);
  if (typeof valueJson !== "string") return failure(ask.id, 400, "invalid_request", "value must be a JSON value");
  if (bytes(valueJson) > MAX_VALUE_BYTES) return failure(ask.id, 413, "too_large", `value must be at most ${MAX_VALUE_BYTES} bytes written out as JSON`);
  // The form token is read here, from the app's own session answer, and goes only to the app's own route: never into the frame.
  const session = await getSession();
  const done = await stateAnswer("/_api/pages/state", { csrf: session.csrf, artifactId, key, baseSeq, valueJson });
  return { id: ask.id, status: done.status, body: done.body };
}
