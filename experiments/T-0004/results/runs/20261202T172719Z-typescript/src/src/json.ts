const utf8 = new TextDecoder('utf-8', { fatal: true });

/** Parses JSON from bytes. Throws on invalid UTF-8 rather than silently replacing bytes. */
export function parseJson(bytes: Uint8Array): unknown {
  return JSON.parse(utf8.decode(bytes));
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
