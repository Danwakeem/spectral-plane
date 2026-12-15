// What we ask GitHub, and how little we believe of its answer (R-0010 §6.2, T-0063). Every answer is untrusted
// data: each field is checked for its type, and anything unexpected refuses the sign-in. Nothing here is logged;
// the code, the access token and the client secret live only in this request.
import type { Env } from "./env";
import type { SignInPerson, SignInProvider } from "./providers";

const GITHUB_WEB = "https://github.com";
const GITHUB_API = "https://api.github.com";
const MAX_ANSWER_BYTES = 65_536;
const ASK_MS = 8000;
/** The most a token or code may be, for GitHub's own formats and with room to spare. */
const MAX_TOKEN = 1024;

/** Where the browser is sent first, and where we exchange the code and read the person. Tests point the two settings at a stand-in. */
export function githubAddresses(env: Env) {
  const web = env.GITHUB_WEB_URL || GITHUB_WEB;
  const api = env.GITHUB_API_URL || GITHUB_API;
  return { authorize: `${web}/login/oauth/authorize`, token: `${web}/login/oauth/access_token`, user: `${api}/user`, emails: `${api}/user/emails` };
}

/** The one provider of this file, behind the interface the sign-in routes use. */
export const github: SignInProvider = {
  id: "github",
  label: "GitHub",
  // The client id (a var) and the client secret (a Worker secret).
  ready: (env) => Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && env.APP_ORIGIN),
  authorizeUrl(env, ask) {
    const location = new URL(githubAddresses(env).authorize);
    location.searchParams.set("client_id", env.GITHUB_CLIENT_ID!);
    location.searchParams.set("redirect_uri", `${env.APP_ORIGIN}/auth/github/callback`);
    // The public profile needs no scope; `user:email` lets us read the verified primary address (and nothing else).
    location.searchParams.set("scope", "user:email");
    location.searchParams.set("state", ask.state);
    return location;
  },
  isCode: (value): value is string => looksLikeCode(value),
  person: githubPerson,
};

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

const own = (value: unknown, name: string): unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value) && Object.hasOwn(value, name)
    ? (value as Record<string, unknown>)[name]
    : undefined;

async function ask(url: string, init: RequestInit): Promise<{ status: number; body: unknown } | null> {
  try {
    // Never follows a redirect: nothing GitHub answers may send our secret or token anywhere else.
    const response = await fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(ASK_MS) });
    return { status: response.status, body: await readJson(response) };
  } catch {
    return null;
  }
}

/**
 * The address GitHub vouches for: the one entry with `primary` and `verified` both true, never the public profile
 * address. Anything unexpected (a failing answer, a missing scope, an entry of the wrong shape, two primaries) is
 * "no address", and the sign-in goes on without one. The core checks the address itself and keeps only a hash.
 */
async function verifiedPrimaryAddress(url: string, token: string): Promise<string | undefined> {
  const answer = await ask(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "spectral-plane" },
  });
  if (!answer || answer.status !== 200 || !Array.isArray(answer.body)) return undefined;
  const found: string[] = [];
  for (const entry of answer.body) {
    const address = own(entry, "email");
    const primary = own(entry, "primary");
    const verified = own(entry, "verified");
    if (typeof address !== "string" || typeof primary !== "boolean" || typeof verified !== "boolean") return undefined;
    if (primary && verified) found.push(address);
  }
  return found.length === 1 ? found[0] : undefined;
}

/**
 * Trades the code for the person's GitHub number, user name and verified primary address. The access token is used
 * for two requests that read the person, and is not stored. "refused": GitHub answered but not as it should.
 * "unreachable": no answer, or a failing one. The address is never in the answer to a failing `/user/emails`.
 */
async function githubPerson(env: Env, got: { code: string }): Promise<SignInPerson | "refused" | "unreachable"> {
  const { code } = got;
  const addresses = githubAddresses(env);
  const exchanged = await ask(addresses.token, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "spectral-plane",
    },
    body: new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID ?? "",
      client_secret: env.GITHUB_CLIENT_SECRET ?? "",
      code,
      redirect_uri: `${env.APP_ORIGIN}/auth/github/callback`,
    }),
  });
  if (!exchanged || exchanged.status >= 500) return "unreachable";
  if (exchanged.status !== 200) return "refused";
  const token = own(exchanged.body, "access_token");
  const kind = own(exchanged.body, "token_type");
  if (typeof token !== "string" || token.length < 1 || token.length > MAX_TOKEN || /[^!-~]/.test(token)) return "refused";
  if (typeof kind !== "string" || kind.toLowerCase() !== "bearer") return "refused";

  const person = await ask(addresses.user, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "spectral-plane" },
  });
  if (!person || person.status >= 500) return "unreachable";
  if (person.status !== 200) return "refused";
  const githubId = own(person.body, "id");
  const login = own(person.body, "login");
  // The core checks both again (the capability is the one place that validates); this keeps the answer's shape honest.
  if (typeof githubId !== "number" || typeof login !== "string") return "refused";
  if (!Number.isSafeInteger(githubId) || githubId < 1) return "refused";
  const address = await verifiedPrimaryAddress(addresses.emails, token);
  const avatar = own(person.body, "avatar_url");
  return {
    subject: String(githubId),
    name: login,
    ...(address === undefined ? {} : { email: { address, hosted: false } }),
    ...(typeof avatar === "string" ? { picture: avatar } : {}),
  };
}

/** A code from GitHub's redirect: a short run of ordinary characters, or not a code at all. */
export const looksLikeCode = (value: string | null): value is string => value !== null && /^[A-Za-z0-9_.~-]{1,256}$/.test(value);
