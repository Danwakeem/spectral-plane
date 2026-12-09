// For requests that undo a take-down. JSON.parse keeps the last of a repeated member and
// rounds a number like 7.0000000000000001 to 7, so the document it returns can say
// something other than what was sent. A receipt that decides whether a hidden page is
// shown again must be unambiguous (R-0005 §6.2), so such a document is refused instead:
// any repeated member name (after unescaping), at any depth, and any number that is not
// a plain whole number (no fraction, no exponent, no sign, no leading zero, at most 16 digits).

import type { CapabilityError } from "@spectral/core";

export const AMBIGUOUS_RECEIPT: CapabilityError = {
  code: "invalid_request",
  message: "takedownId must be written once, as a plain whole number (no fraction, exponent or sign), and the body must repeat no field",
};

const WHITESPACE = new Set([" ", "\t", "\n", "\r"]);

/** True if `text` is one JSON document with no repeated member and only plain whole numbers. */
export function isUnambiguousJson(text: string): boolean {
  let at = 0;
  const skip = () => {
    while (at < text.length && WHITESPACE.has(text[at]!)) at++;
  };
  const string = (): string | null => {
    // Whatever JSON.parse accepts as a string is a string here; only its end is found by hand.
    const start = at++;
    while (at < text.length && text[at] !== '"') at += text[at] === "\\" ? 2 : 1;
    if (at >= text.length) return null;
    at++;
    try {
      return JSON.parse(text.slice(start, at));
    } catch {
      return null;
    }
  };
  let depth = 0;
  // Nesting this deep is no receipt, and would overflow the stack of the parser below.
  const value = (): boolean => (depth++ < 64 ? nested() : false) && (depth--, true);
  const nested = (): boolean => {
    skip();
    const c = text[at];
    if (c === '"') return string() !== null;
    if (c === "{") {
      at++;
      const seen = new Set<string>();
      skip();
      if (text[at] === "}") return at++ >= 0;
      for (;;) {
        skip();
        if (text[at] !== '"') return false;
        const name = string();
        if (name === null || seen.has(name)) return false;
        seen.add(name);
        skip();
        if (text[at++] !== ":" || !value()) return false;
        skip();
        const next = text[at++];
        if (next === "}") return true;
        if (next !== ",") return false;
      }
    }
    if (c === "[") {
      at++;
      skip();
      if (text[at] === "]") return at++ >= 0;
      for (;;) {
        if (!value()) return false;
        skip();
        const next = text[at++];
        if (next === "]") return true;
        if (next !== ",") return false;
      }
    }
    const token = /^(?:true|false|null|(?:0|[1-9][0-9]{0,15})(?![0-9.eE]))/.exec(text.slice(at, at + 24))?.[0];
    if (token === undefined) return false;
    at += token.length;
    return true;
  };
  if (!value()) return false;
  skip();
  return at === text.length;
}
