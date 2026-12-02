import { createHmac } from "node:crypto";
import { invalid } from "./errors.js";

/**
 * A cursor is "<last version returned>.<MAC over artifact id and that number>". The MAC
 * ensures that only cursors this service issued, for this artifact, are accepted.
 */
export function encodeCursor(key: Buffer, id: string, after: number): string {
  const mac = createHmac("sha256", key).update(`${id}\n${after}`).digest("base64url").slice(0, 22);
  return `${after}.${mac}`;
}

export function decodeCursor(key: Buffer, id: string, cursor: unknown): number {
  if (typeof cursor === "string") {
    const match = /^([1-9][0-9]{0,14})\./.exec(cursor);
    if (match) {
      const after = Number(match[1]);
      if (encodeCursor(key, id, after) === cursor) return after;
    }
  }
  throw invalid("cursor is not valid for this artifact");
}
