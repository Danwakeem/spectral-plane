// Sign in with Google (R-0012 §2, T-0089): OpenID Connect, the authorization-code flow. Every answer is untrusted
// data. The ID token is checked without a library: its RS256 signature against the keys Google publishes at a
// fixed address (Web Crypto), then `iss`, `aud`, `exp` and `nonce`. Nothing here is logged; the code, the token,
// the keys' cache and the client secret live only in this request or this isolate's memory.
import type { Env } from "./env";
import type { SignInPerson, SignInProvider } from "./providers";

const GOOGLE_AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const GOOGLE_KEYS = "https://www.googleapis.com/oauth2/v3/certs";
const MAX_ANSWER_BYTES = 65_536;
const MAX_ID_TOKEN = 16_384;
const ASK_MS = 8000;
/** Google's keys are kept no longer than its own headers say, and never longer than a day. */
const MAX_KEY_SECONDS = 86_400;

/** Where the browser is sent, where the code is traded and where the keys are. Tests point the three settings at a stand-in. */
export function googleAddresses(env: Env) {
  return {
    authorize: env.GOOGLE_AUTHORIZE_URL || GOOGLE_AUTHORIZE,
    token: env.GOOGLE_TOKEN_URL || GOOGLE_TOKEN,
    keys: env.GOOGLE_KEYS_URL || GOOGLE_KEYS,
  };
}

export const google: SignInProvider = {
  id: "google",
  label: "Google",
  // The client id (a var) and the client secret (a Worker secret); either missing, the route is "not set up".
  ready: (env) => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.APP_ORIGIN),
  authorizeUrl(env, ask) {
    const location = new URL(googleAddresses(env).authorize);
    location.searchParams.set("client_id", env.GOOGLE_CLIENT_ID!);
    location.searchParams.set("redirect_uri", `${env.APP_ORIGIN}/auth/google/callback`);
    location.searchParams.set("response_type", "code");
    location.searchParams.set("scope", "openid email profile");
    location.searchParams.set("state", ask.state);
    location.searchParams.set("nonce", ask.nonce);
    return location;
  },
  // Google documents no alphabet or length for its codes; its own examples and real codes look like `4/0A...`. A slash
  // is allowed (GitHub's pattern has none), everything else stays ordinary URL-safe characters, and the length is bounded.
  isCode: (value): value is string => value !== null && /^[A-Za-z0-9_.~/-]{1,512}$/.test(value),
  person: googlePerson,
};

const own = (value: unknown, name: string): unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value) && Object.hasOwn(value, name)
    ? (value as Record<string, unknown>)[name]
    : undefined;

async function readJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) return undefined;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_ANSWER_BYTES) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes));
  } catch {
    return undefined;
  }
}

async function ask(url: string, init: RequestInit): Promise<{ status: number; body: unknown; headers: Headers } | null> {
  try {
    // Never follows a redirect: nothing Google answers may send our secret anywhere else.
    const response = await fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(ASK_MS) });
    return { status: response.status, body: await readJson(response), headers: response.headers };
  } catch {
    return null;
  }
}

// --- Google's published keys ----------------------------------------------------------------------------------------
// Kept in this isolate's memory only as long as the answer's `Cache-Control: max-age` (less its `Age`) allows, at most
// a day. An answer without a max-age, or with no-store or no-cache, is not kept at all. A value, never a promise.
type Jwk = { kid: string; n: string; e: string };
let keyCache: { keys: Jwk[]; until: number } | undefined;

/** Drops the kept keys. For tests. */
export function resetGoogleKeys(): void {
  keyCache = undefined;
}

function secondsToKeep(headers: Headers): number {
  const control = (headers.get("cache-control") ?? "").toLowerCase();
  if (/(^|[ ,])(no-store|no-cache|private)([ ,=]|$)/.test(control)) return 0;
  const maxAge = /(?:^|[ ,])max-age=(\d{1,9})(?:[ ,]|$)/.exec(control)?.[1];
  if (maxAge === undefined) return 0;
  const age = /^\d{1,9}$/.test(headers.get("age") ?? "") ? Number(headers.get("age")) : 0;
  return Math.max(0, Math.min(Number(maxAge) - age, MAX_KEY_SECONDS));
}

async function googleKeys(env: Env, fresh: boolean): Promise<Jwk[] | null> {
  if (!fresh && keyCache && Date.now() < keyCache.until) return keyCache.keys;
  const answer = await ask(googleAddresses(env).keys, { headers: { Accept: "application/json" } });
  if (!answer || answer.status !== 200) return null;
  const list = own(answer.body, "keys");
  if (!Array.isArray(list)) return null;
  const keys: Jwk[] = [];
  for (const entry of list) {
    const [kid, kty, alg, n, e] = ["kid", "kty", "alg", "n", "e"].map((name) => own(entry, name));
    // Only RSA keys for RS256; anything else Google publishes is not ours to use.
    if (typeof kid === "string" && kty === "RSA" && (alg === undefined || alg === "RS256") && typeof n === "string" && typeof e === "string") keys.push({ kid, n, e });
  }
  const seconds = secondsToKeep(answer.headers);
  keyCache = seconds > 0 ? { keys, until: Date.now() + seconds * 1000 } : undefined;
  return keys;
}

const b64url = /^[A-Za-z0-9_-]+$/;
function decode(part: string): Uint8Array | null {
  if (!b64url.test(part)) return null;
  try {
    const binary = atob(part.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (part.length % 4)) % 4));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}
const decodeJson = (part: string): unknown => {
  const bytes = decode(part);
  if (!bytes) return undefined;
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes));
  } catch {
    return undefined;
  }
};

/** "ok" with the claims; "refused" for any token that is not exactly right; "unreachable" when Google's keys cannot be had. */
async function checkIdToken(env: Env, token: string, nonce: string): Promise<{ claims: unknown } | "refused" | "unreachable"> {
  const parts = token.split(".");
  if (parts.length !== 3) return "refused";
  const header = decodeJson(parts[0]!);
  const kid = own(header, "kid");
  if (own(header, "alg") !== "RS256" || typeof kid !== "string") return "refused";
  const signature = decode(parts[2]!);
  if (!signature) return "refused";

  // The key by its id: from what is kept, else once from Google; a key Google does not publish signs nobody in.
  let keys = await googleKeys(env, false);
  if (keys === null) return "unreachable";
  let jwk = keys.find((k) => k.kid === kid);
  if (!jwk) {
    keys = await googleKeys(env, true);
    if (keys === null) return "unreachable";
    jwk = keys.find((k) => k.kid === kid);
  }
  if (!jwk) return "refused";
  let valid = false;
  try {
    const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  } catch {
    return "refused";
  }
  if (!valid) return "refused";

  const claims = decodeJson(parts[1]!);
  const iss = own(claims, "iss");
  const exp = own(claims, "exp");
  if (iss !== "https://accounts.google.com" && iss !== "accounts.google.com") return "refused";
  if (typeof own(claims, "aud") !== "string" || own(claims, "aud") !== env.GOOGLE_CLIENT_ID) return "refused";
  if (typeof exp !== "number" || !Number.isFinite(exp) || exp * 1000 <= Date.now()) return "refused";
  if (typeof own(claims, "nonce") !== "string" || own(claims, "nonce") !== nonce) return "refused";
  return { claims };
}

/** A Gmail address is one Google itself runs, and says so (R-0012 A1, A2). Only then is it "hosted". */
const isGmail = (address: string) => address.split("@").length === 2 && /@gmail\.com$/i.test(address);

async function googlePerson(env: Env, got: { code: string; nonce: string }): Promise<SignInPerson | "refused" | "unreachable"> {
  const addresses = googleAddresses(env);
  const exchanged = await ask(addresses.token, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID ?? "",
      client_secret: env.GOOGLE_CLIENT_SECRET ?? "",
      code: got.code,
      grant_type: "authorization_code",
      redirect_uri: `${env.APP_ORIGIN}/auth/google/callback`,
    }),
  });
  if (!exchanged || exchanged.status >= 500) return "unreachable";
  if (exchanged.status !== 200) return "refused";
  const idToken = own(exchanged.body, "id_token");
  if (typeof idToken !== "string" || idToken.length < 1 || idToken.length > MAX_ID_TOKEN) return "refused";

  const checked = await checkIdToken(env, idToken, got.nonce);
  if (checked === "refused" || checked === "unreachable") return checked;
  const { claims } = checked;
  const sub = own(claims, "sub");
  if (typeof sub !== "string" || !/^[!-~]{1,255}$/.test(sub)) return "refused";
  const name = own(claims, "name");
  const email = own(claims, "email");
  // Only a verified address is ever handed on, and it is "hosted" only for Gmail. `email_verified` must be the boolean true.
  const address = own(claims, "email_verified") === true && typeof email === "string" ? email : undefined;
  const picture = own(claims, "picture");
  return {
    subject: sub,
    name: typeof name === "string" && name.trim() !== "" ? name : "Google account",
    ...(address === undefined ? {} : { email: { address, hosted: isGmail(address) } }),
    ...(typeof picture === "string" ? { picture } : {}),
  };
}
