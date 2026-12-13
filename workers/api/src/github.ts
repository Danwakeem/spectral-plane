// What we ask GitHub, and how little we believe of its answer (R-0010 §6.2, T-0063). Every answer is untrusted
// data: each field is checked for its type, and anything unexpected refuses the sign-in. Nothing here is logged;
// the code, the access token and the client secret live only in this request.
import type { Env } from "./env";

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
  return { authorize: `${web}/login/oauth/authorize`, token: `${web}/login/oauth/access_token`, user: `${api}/user` };
}

/** Whether sign-in is set up: the client id (a var) and the client secret (a Worker secret). */
export const signInReady = (env: Env) => Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && env.APP_ORIGIN);

export type GithubAnswer = { githubId: number; login: string } | "refused" | "unreachable";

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
 * Trades the code for the person's GitHub number and user name. The access token is used once, for the one
 * request that reads the person, and is not stored. "refused": GitHub answered but not as it should.
 * "unreachable": no answer, or a failing one.
 */
export async function githubPerson(env: Env, code: string): Promise<GithubAnswer> {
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
  return { githubId, login };
}

/** A code from GitHub's redirect: a short run of ordinary characters, or not a code at all. */
export const looksLikeCode = (value: string | null): value is string => value !== null && /^[A-Za-z0-9_.~-]{1,256}$/.test(value);
