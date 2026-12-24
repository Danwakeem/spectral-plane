// THE RUNTIME CONTROL on what either Worker logs (T-0018). Loading this module
// makes every console method inert; the originals stay private, reachable only
// through writeRecord, which prints nothing but a record of closed-set values.
// So any other way of logging is silently dropped: direct, computed or aliased
// calls, other modules, dependencies.
//
// It MUST be the first import of every Worker entry (scripts/deploy-guard checks
// that). ES modules evaluate their imports depth-first, in source order, before
// the importing module's own body. Being first means every other module and
// dependency is evaluated after this one, so a module that keeps a reference to
// a console method while loading keeps an inert one.
//
// One thing is evaluated even earlier: built-in modules. node:console copies the
// native functions as it loads, so each wrangler config replaces it (and
// "console") with ./inert-console through "alias".

const original = {
  log: console.log.bind(console),
  error: console.error.bind(console),
};
const { ownKeys } = Reflect;
const { isInteger } = Number;

const methods = console as unknown as Record<string, unknown>;
const drop = () => {};
// Every function the object has or inherits, whatever it is called.
for (let on: object | null = console; on && on !== Object.prototype; on = Object.getPrototypeOf(on)) {
  for (const name of Object.getOwnPropertyNames(on)) {
    if (name !== "constructor" && typeof methods[name] === "function") methods[name] = drop;
  }
}

export type LogEvent = "publish" | "revise" | "take_down" | "put_back" | "image" | "error";
/** Where a failure was caught. Chosen by the call site, never read from the error. */
export type ErrorClass = "api_request" | "view_request" | "view_resolve" | "domain_quota";

/** A call to Cloudflare's custom hostnames (T-0268). */
export type HostnameOp = "quota" | "create" | "get" | "find" | "recheck" | "remove";

/** How a turn of the in-app assistant ended (T-0263). */
export type TurnOutcome = "made" | "changed" | "refused" | "failed";

/**
 * What a call to the assistant's model is measured by (T-0263): how it went, where its text was found, and counts. `bound` is the
 * byte bound its worst case was reserved for; `neurons` and the token counts are what the answer reported, left out if it gave none.
 */
export interface ModelCallFigures {
  failed: boolean;
  textAt: "choices" | "response" | "none";
  finish: "stop" | "length" | "other" | "none";
  thought: boolean;
  bound: number;
  ms: number;
  neurons?: unknown;
  promptTokens?: unknown;
  completionTokens?: unknown;
}

const { isFinite } = Number;
/** A count as it may be printed: a finite number from 0 to ten million, else nothing. */
const count = (value: unknown): string | null => (typeof value === "number" && isFinite(value) && value >= 0 && value <= 10_000_000 ? "" + value : null);

/** The assistant's two records, built from checked values as the one below is. Anything else prints nothing. */
function writeAssistantRecord(record: Record<string, unknown>): void {
  const { event, outcome, failed, textAt, finish, thought } = record;
  const keys = ownKeys(record);
  if (event === "assistant_turn") {
    for (let i = 0; i < keys.length; i++) if (keys[i] !== "event" && keys[i] !== "outcome") return;
    if (outcome !== "made" && outcome !== "changed" && outcome !== "refused" && outcome !== "failed") return;
    original.log('{"event":"assistant_turn","outcome":"' + outcome + '"}');
    return;
  }
  const names = ["event", "failed", "textAt", "finish", "thought", "bound", "ms", "neurons", "promptTokens", "completionTokens"];
  for (let i = 0; i < keys.length; i++) if (typeof keys[i] !== "string" || !names.includes(keys[i] as string)) return;
  if (typeof failed !== "boolean" || typeof thought !== "boolean") return;
  if (textAt !== "choices" && textAt !== "response" && textAt !== "none") return;
  if (finish !== "stop" && finish !== "length" && finish !== "other" && finish !== "none") return;
  let line = '{"event":"model_call","failed":' + failed + ',"textAt":"' + textAt + '","finish":"' + finish + '","thought":' + thought;
  // A figure the answer did not give, or gave as anything but a count, is printed as null.
  for (let i = 5; i < names.length; i++) line += ',"' + names[i] + '":' + (count(record[names[i]!]) ?? "null");
  original.log(line + "}");
}

const { isArray } = Array;
/** An HTTP status, or null where no answer came at all. */
const answerStatus = (value: unknown): string | null =>
  value === null ? "null" : typeof value === "number" && isInteger(value) && value >= 100 && value <= 599 ? "" + value : null;

/** The two records of a domain's outside calls that did not succeed (T-0268): a fixed word and numbers, never a name, a token or a message. */
function writeDomainRecord(record: Record<string, unknown>): void {
  const { event, op, status, codes } = record;
  const keys = ownKeys(record);
  const answered = answerStatus(status);
  if (answered === null) return;
  if (event === "domain_dns") {
    for (let i = 0; i < keys.length; i++) if (keys[i] !== "event" && keys[i] !== "status") return;
    original.error('{"event":"domain_dns","status":' + answered + "}");
    return;
  }
  for (let i = 0; i < keys.length; i++) if (keys[i] !== "event" && keys[i] !== "op" && keys[i] !== "status" && keys[i] !== "codes") return;
  if (op !== "quota" && op !== "create" && op !== "get" && op !== "find" && op !== "recheck" && op !== "remove") return;
  if (!isArray(codes) || codes.length > 5) return;
  let list = "";
  for (let i = 0; i < codes.length; i++) {
    const code: unknown = codes[i];
    if (typeof code !== "number" || !isInteger(code) || code < 0 || code > 10_000_000) return;
    list += (i === 0 ? "" : ",") + code;
  }
  original.error('{"event":"domain_cloudflare","op":"' + op + '","status":' + answered + ',"codes":[' + list + "]}");
}

/**
 * Prints `{event, status, errorClass?}` if
 * the record holds exactly that, with values from the closed sets; otherwise
 * nothing. Checked here, at write time, and the line is built from the checked
 * values. (Not covered: code that patches JSON.stringify or a prototype's toJSON,
 * which workerd uses to ship every log line, can still change the bytes.)
 */
export function writeRecord(record: unknown): void {
  if (typeof record !== "object" || record === null) return;
  // Each is read once: a getter cannot answer the check and the print differently.
  const { event, status, errorClass } = record as Record<string, unknown>;
  if (event === "model_call" || event === "assistant_turn") return writeAssistantRecord({ ...(record as Record<string, unknown>) });
  if (event === "domain_cloudflare" || event === "domain_dns") return writeDomainRecord({ ...(record as Record<string, unknown>) });
  const keys = ownKeys(record);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] !== "event" && keys[i] !== "status" && keys[i] !== "errorClass") return;
  }
  if (
    event !== "publish" && event !== "revise" && event !== "take_down" && event !== "put_back" &&
    event !== "image" && event !== "error"
  ) return;
  if (typeof status !== "number" || !isInteger(status) || status < 100 || status > 599) return;
  let line = '{"event":"' + event + '","status":' + status;
  if (errorClass !== undefined) {
    if (errorClass !== "api_request" && errorClass !== "view_request" && errorClass !== "view_resolve" && errorClass !== "domain_quota") return;
    line += ',"errorClass":"' + errorClass + '"';
  }
  (event === "error" ? original.error : original.log)(line + "}");
}
