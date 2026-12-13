import { sha256Hex } from "./ids";

/**
 * How a caller was found: a publish key in the old PUBLISH_KEY_HASHES list, in a KEY_… secret (R-0009 §3.1) or in the
 * database, or an OAuth access token a person allowed (R-0011).
 */
export type KeyPath = "legacy-list" | "key-secret" | "account-key" | "oauth";

export interface AgentPrincipal {
  /** The publish-key label, e.g. "agent:claude" or "e2e". Never the key. */
  label: string;
  /** Set by `authenticate`; `whoami` reports it. */
  via?: KeyPath;
  /** Set only for a person's key: the account it belongs to. The label is then `user:<account>`. */
  account?: string;
  /**
   * Set only for the signed-in house account's own session (never by `authenticate`): that person also acts on
   * the house's pages, the ones with no owner that `e2e` did not make (R-0010 S7, T-0064).
   */
  house?: boolean;
}

/**
 * What the adapter supplies to recognise an OAuth access token (R-0011 §3). Offered only where a token may be used.
 * The decision is made here, in `authenticate`: the adapter finds the grant and reads the account, nothing more.
 */
export interface TokenLookup {
  /** The account and client a valid, unexpired access token for this resource belongs to, or null. */
  findGrant(token: string): Promise<{ accountId: string; clientId: string } | null>;
  /** The rule keys use: false for an account that is suspended or does not exist. */
  accountIsActive(accountId: string): Promise<boolean>;
}

// An account id is a random UUID (`capabilities.ts`), whatever a grant says.
const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Names of the three shapes R-0009 §3.1 allows, and nothing else. The agent part is words of capitals
// and digits joined by single underscores, so a label is never empty and never has a leading, trailing
// or doubled hyphen: KEY_AGENT_, KEY_AGENT__, KEY_AGENT__X and KEY_AGENT_X_ name no key.
const KEY_NAME = /^KEY_(?:(E2E)|(FOUNDER)|AGENT_([A-Z0-9]+(?:_[A-Z0-9]+)*))$/;
// A value is a key (32 to 128 letters and digits) or a fingerprint.
const KEY_FORM = /^[A-Za-z0-9]{32,128}$/;
const FINGERPRINT_FORM = /^sha256:([0-9a-f]{64})$/;
// A fingerprint pasted without its prefix must not become a working key, in whatever letter case a
// tool printed it. Today's keys are 64 hex characters and stay valid through the old list only.
const BARE_FINGERPRINT = /^[0-9a-fA-F]{64}$/;

function labelOf(name: string): string | null {
  const match = KEY_NAME.exec(name);
  if (!match) return null;
  if (match[1]) return "e2e";
  if (match[2]) return "founder";
  return `agent:${match[3]!.toLowerCase().replaceAll("_", "-")}`;
}

/** The fingerprint a secret's value stands for, or null if the value opens nothing. */
async function fingerprintOf(value: string): Promise<string | null> {
  const given = FINGERPRINT_FORM.exec(value);
  if (given) return given[1]!;
  if (KEY_FORM.test(value) && !BARE_FINGERPRINT.test(value)) return sha256Hex(value);
  return null;
}

/** Compares two strings without stopping at the first difference. */
export function same(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length && i < b.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Resolves a publish key to a principal, from this request's `env` alone: nothing is kept between
 * requests, so a deleted secret stops working at once (R-0009 §3.1).
 *
 * A key is accepted if it is held by exactly one `KEY_E2E`, `KEY_FOUNDER` or `KEY_AGENT_…` binding
 * (a string: the key itself, or `sha256:` and its fingerprint), or, if no such binding holds it, by the
 * PUBLISH_KEY_HASHES secret: a JSON object of label -> lowercase hex SHA-256 of that label's key. A key
 * in two `KEY_…` bindings opens nothing. A missing or malformed list disables only the list.
 * Last, a person's key is looked up in the database by fingerprint (T-0061). Keys and fingerprints are never
 * returned or logged.
 *
 * `tokens` is given only where an OAuth access token may be used (R-0011). Then a value that contains a colon is a
 * token, and only that: it goes to `findGrant`, then to the same active-account rule keys have, and becomes the
 * caller `user:<account id>` with `via: "oauth"`, never more than that account's own key (no founder, house or
 * `e2e` caller). A colon is in no key (32 to 128 letters and digits). Without `tokens`, such a value is an unknown
 * key, as before.
 */
export async function authenticate(
  key: string | null,
  env: object,
  /** Looks a person's key up by fingerprint; asked last, once, and never cached. */
  findAccountKey?: (fingerprint: string) => Promise<{ accountId: string } | null>,
  tokens?: TokenLookup,
): Promise<AgentPrincipal | null> {
  if (!key) return null;
  if (tokens && key.includes(":")) {
    const grant = await tokens.findGrant(key);
    if (!grant || !ACCOUNT_ID.test(grant.accountId) || !(await tokens.accountIsActive(grant.accountId))) return null;
    return { label: `user:${grant.accountId}`, via: "oauth", account: grant.accountId };
  }
  const hash = await sha256Hex(key);
  const bindings = env as Record<string, unknown>;

  // Own names only (never the prototype's), string values only (env also holds D1, R2 and service bindings).
  const held: Array<Promise<{ label: string; fingerprint: string | null }>> = [];
  for (const name of Object.keys(bindings)) {
    const label = labelOf(name);
    const value = bindings[name];
    if (label !== null && typeof value === "string") {
      held.push(fingerprintOf(value).then((fingerprint) => ({ label, fingerprint })));
    }
  }
  const matches = (await Promise.all(held)).filter((entry) => entry.fingerprint !== null && same(entry.fingerprint, hash));
  if (matches.length > 1) return null;
  if (matches.length === 1) return { label: matches[0]!.label, via: "key-secret" };

  const list = legacyList(bindings["PUBLISH_KEY_HASHES"]);
  // Only this old list stops at the first match; the KEY_… secrets above are all compared without
  // stopping early. Either way, comparing hashes of a high-entropy key leaks nothing useful through timing.
  const match = list?.find(([, value]) => typeof value === "string" && same(value, hash));
  if (match) return { label: match[0], via: "legacy-list" };

  // A person's key, last: a revoked key is not found, so it is refused on the next request.
  const account = await findAccountKey?.(hash);
  return account ? { label: `user:${account.accountId}`, via: "account-key", account: account.accountId } : null;
}

function legacyList(keyHashes: unknown): Array<[string, unknown]> | null {
  if (typeof keyHashes !== "string" || !keyHashes) return null;
  let table: unknown;
  try {
    table = JSON.parse(keyHashes);
  } catch {
    return null;
  }
  if (typeof table !== "object" || table === null || Array.isArray(table)) return null;
  return Object.entries(table);
}
