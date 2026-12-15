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
export type ErrorClass = "api_request" | "view_request" | "view_resolve";
/** Every flag the code reads, so that a flag's name can be logged. */
export type FlagKey = "spectral-revise" | "spectral-preview-images" | "spectral-state" | "spectral-wait" | "spectral-oauth-connectors" | "spectral-image-shrink" | "spectral-image-fetch" | "spectral-chat-preview" | "spectral-comments" | "spectral-profiles" | "sign-in-google" | "sign-in-email-join";
/** Why PostHog gave no complete answer. */
export type FlagFailure = "timeout" | "network" | "status" | "quota" | "errors" | "malformed" | "missing";

/**
/**
 * Prints `{event, status, errorClass?}`, or `{event: "flag", flag, reason}`, if
 * the record holds exactly that, with values from the closed sets; otherwise
 * nothing. Checked here, at write time, and the line is built from the checked
 * values. (Not covered: code that patches JSON.stringify or a prototype's toJSON,
 * which workerd uses to ship every log line, can still change the bytes.)
 */
export function writeRecord(record: unknown): void {
  if (typeof record !== "object" || record === null) return;
  // Each is read once: a getter cannot answer the check and the print differently.
  const { event, status, errorClass, flag, reason } = record as Record<string, unknown>;
  const second = event === "flag" ? "flag" : "status";
  const third = event === "flag" ? "reason" : "errorClass";
  const keys = ownKeys(record);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] !== "event" && keys[i] !== second && keys[i] !== third) return;
  }
  if (event === "flag") {
    if (
      flag !== "spectral-revise" && flag !== "spectral-preview-images" && flag !== "spectral-state" &&
      flag !== "spectral-oauth-connectors" && flag !== "spectral-image-shrink" && flag !== "spectral-image-fetch" &&
      flag !== "spectral-chat-preview" && flag !== "spectral-comments" && flag !== "spectral-profiles" &&
      flag !== "sign-in-google" && flag !== "sign-in-email-join"
    ) return;
    if (
      reason !== "timeout" && reason !== "network" && reason !== "status" && reason !== "quota" &&
      reason !== "errors" && reason !== "malformed" && reason !== "missing"
    ) return;
    original.log('{"event":"flag","flag":"' + flag + '","reason":"' + reason + '"}');
    return;
  }
  if (
    event !== "publish" && event !== "revise" && event !== "take_down" && event !== "put_back" &&
    event !== "image" && event !== "error"
  ) return;
  if (typeof status !== "number" || !isInteger(status) || status < 100 || status > 599) return;
  let line = '{"event":"' + event + '","status":' + status;
  if (errorClass !== undefined) {
    if (errorClass !== "api_request" && errorClass !== "view_request" && errorClass !== "view_resolve") return;
    line += ',"errorClass":"' + errorClass + '"';
  }
  (event === "error" ? original.error : original.log)(line + "}");
}
