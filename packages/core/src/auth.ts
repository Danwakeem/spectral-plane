import { sha256Hex } from "./ids";

export interface AgentPrincipal {
  /** The publish-key label, e.g. "agent:claude" or "e2e". Never the key. */
  label: string;
}

/**
 * Resolves a publish key to a principal. `keyHashes` is the PUBLISH_KEY_HASHES
 * secret: a JSON object of label -> lowercase hex SHA-256 of that label's key.
 * Anything missing or malformed authenticates nobody.
 */
export async function authenticate(
  key: string | null,
  keyHashes: string | undefined,
): Promise<AgentPrincipal | null> {
  if (!key || !keyHashes) return null;
  let table: unknown;
  try {
    table = JSON.parse(keyHashes);
  } catch {
    return null;
  }
  if (typeof table !== "object" || table === null || Array.isArray(table)) return null;
  // Comparing hashes of a high-entropy key leaks nothing useful through timing.
  const hash = await sha256Hex(key);
  const match = Object.entries(table).find(([, value]) => value === hash);
  return match ? { label: match[0] } : null;
}
