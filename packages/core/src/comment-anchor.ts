// What a comment's text and anchor may be (R-0016 §4.2, §10.2; T-0093 verification, corrections 4 and 7). Both are
// untrusted input from a person, an agent or a page: every field is checked to its pattern and limit here, and what is
// stored is rebuilt from the checked fields, never the input. Nothing here interprets them: the core never looks
// for the part on the page, and a comment's text is never markup, a class, a selector or script.

/** The most characters (code points) in a note. */
export const MAX_COMMENT_CHARS = 4_000;
/** The most UTF-8 bytes in a note. */
export const MAX_COMMENT_BYTES = 16_384;
/** The most UTF-8 bytes in an anchor, written out as stored. */
export const MAX_ANCHOR_BYTES = 2_048;

/**
 * C0 and C1 controls other than newline and tab, the bidi controls U+202A to U+202E and U+2066 to U+2069, and the
 * line and paragraph separators. A note with one could read differently from what it says, in the interface and in a
 * terminal. Lone surrogates are refused apart, with `isWellFormed`.
 */
const BIDI_AND_LINE_SEPARATORS = `${String.fromCharCode(0x202A)}-${String.fromCharCode(0x202E)}${String.fromCharCode(0x2066)}-${String.fromCharCode(0x2069)}${String.fromCharCode(0x2028)}${String.fromCharCode(0x2029)}`;
const REFUSED_ANY = new RegExp(`[\\p{Cc}${BIDI_AND_LINE_SEPARATORS}]`, "u");
const REFUSED_KEEPING_LINES = new RegExp(`[^\\P{Cc}\\n\\t]|[${BIDI_AND_LINE_SEPARATORS}]`, "u");

/** Whether a text holds a character a comment never has: a refused control or bidi character, or a lone surrogate. */
export function hasRefusedCharacter(text: string, allowLines = false): boolean {
  return !text.isWellFormed() || (allowLines ? REFUSED_KEEPING_LINES : REFUSED_ANY).test(text);
}

const codePoints = (text: string) => [...text].length;
const utf8 = (text: string) => new TextEncoder().encode(text).byteLength;

export type Checked<T> = { ok: true; value: T } | { ok: false; message: string };
const bad = (message: string): Checked<never> => ({ ok: false, message });

/** A note as it is stored: the text as sent (a Windows line end, CRLF, becomes LF), or why it is refused. */
export function noteOf(input: unknown, what = "text"): Checked<string> {
  if (typeof input !== "string") return bad(`${what} must be a string`);
  const raw = input.replaceAll("\r\n", "\n");
  if (raw.trim() === "") return bad(`${what} must not be empty`);
  if (hasRefusedCharacter(raw, true)) {
    return bad(
      `${what} must be plain text: control characters (other than newline and tab), direction-changing characters and lone surrogates are not accepted`,
    );
  }
  if (codePoints(raw) > MAX_COMMENT_CHARS || utf8(raw) > MAX_COMMENT_BYTES) {
    return bad(`${what} must be at most ${MAX_COMMENT_CHARS} characters and ${MAX_COMMENT_BYTES} bytes of UTF-8`);
  }
  return { ok: true, value: raw };
}

// A tag name as the HTML parser lowercases it. Path steps are `tag[n]`, n from 1, counting same-tag siblings.
const TAG = /^[a-z][a-z0-9-]{0,31}$/;
const STEP = /^[a-z][a-z0-9-]{0,31}\[[1-9][0-9]{0,4}\]$/;
const LOOK = /^[0-9a-f]{64}$/;
const MAX_ID = 100;
const MAX_STEPS = 32;
const MAX_QUOTE = 300;
const MAX_CONTEXT = 32;
const MAX_SNAPSHOT = 200;
const MAX_COUNT = 100_000;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown, min: number): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= MAX_COUNT;
const isFraction = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;

/** An element's `id` as the anchor may hold it: text with no space, no refused character, 1 to 100 characters. */
function idOf(value: unknown): string | null {
  if (typeof value !== "string" || value === "" || codePoints(value) > MAX_ID) return null;
  return hasRefusedCharacter(value) || /\s/u.test(value) ? null : value;
}

/** A piece of the page's own text (quote, prefix, suffix): plain text of at most `max` characters. */
function pageText(value: unknown, max: number, nonEmpty: boolean): string | null {
  if (typeof value !== "string" || (nonEmpty && value === "") || codePoints(value) > max) return null;
  return hasRefusedCharacter(value) ? null : value;
}

function only(object: Record<string, unknown>, names: string[]): boolean {
  return Object.keys(object).every((key) => names.includes(key));
}

const refused = (what: string) => bad(`anchor.${what} is not valid. See the tool's description for the anchor's fields`);

/**
 * The anchor as it is stored (its JSON text, rebuilt from the checked fields), or why it is refused. `undefined` and
 * `null` mean the whole page. At least one of `id`, `path` and `text` must be there: an anchor with none could never be
 * found again.
 */
export function anchorOf(raw: unknown): Checked<string | null> {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (!isObject(raw)) return bad("anchor must be an object, or left out for a comment on the whole page");
  if (!only(raw, ["tag", "id", "path", "look", "twins", "text", "at", "snapshot"])) return refused("(an unknown field)");
  const anchor: Record<string, unknown> = {};

  if (typeof raw["tag"] !== "string" || !TAG.test(raw["tag"])) return refused("tag");
  anchor["tag"] = raw["tag"];

  if (raw["id"] !== undefined) {
    const id = idOf(raw["id"]);
    if (id === null) return refused("id");
    anchor["id"] = id;
  }

  if (raw["path"] !== undefined) {
    const path = raw["path"];
    if (!isObject(path) || !only(path, ["from", "steps"])) return refused("path");
    const from = path["from"] === null ? null : idOf(path["from"]);
    const steps = path["steps"];
    if (path["from"] !== null && from === null) return refused("path.from");
    if (!Array.isArray(steps) || steps.length > MAX_STEPS || !steps.every((s) => typeof s === "string" && STEP.test(s))) {
      return refused("path.steps");
    }
    anchor["path"] = { from, steps: [...steps] };
  }

  if (raw["look"] !== undefined) {
    if (typeof raw["look"] !== "string" || !LOOK.test(raw["look"])) return refused("look");
    anchor["look"] = raw["look"];
  }
  if (raw["twins"] !== undefined) {
    if (!isCount(raw["twins"], 1)) return refused("twins");
    anchor["twins"] = raw["twins"];
  }

  if (raw["text"] !== undefined) {
    const text = raw["text"];
    if (!isObject(text) || !only(text, ["quote", "prefix", "suffix", "position", "nth", "of"])) return refused("text");
    const quote = pageText(text["quote"], MAX_QUOTE, true);
    const prefix = pageText(text["prefix"], MAX_CONTEXT, false);
    const suffix = pageText(text["suffix"], MAX_CONTEXT, false);
    if (quote === null) return refused("text.quote");
    if (prefix === null) return refused("text.prefix");
    if (suffix === null) return refused("text.suffix");
    if (!isCount(text["position"], 0)) return refused("text.position");
    if (!isCount(text["of"], 1) || !isCount(text["nth"], 1) || text["nth"] > text["of"]) return refused("text.nth and text.of");
    anchor["text"] = { quote, prefix, suffix, position: text["position"], nth: text["nth"], of: text["of"] };
  }

  if (anchor["id"] === undefined && anchor["path"] === undefined && anchor["text"] === undefined) {
    return bad("anchor needs an id, a path or text to be found again; leave anchor out to comment on the whole page");
  }

  if (raw["at"] !== undefined) {
    const at = raw["at"];
    if (!isObject(at) || !only(at, ["fx", "fy"]) || !isFraction(at["fx"]) || !isFraction(at["fy"])) return refused("at");
    anchor["at"] = { fx: at["fx"], fy: at["fy"] };
  }

  const snapshot = raw["snapshot"];
  if (typeof snapshot !== "string" || snapshot.trim() === "" || codePoints(snapshot) > MAX_SNAPSHOT || hasRefusedCharacter(snapshot, true)) {
    return refused("snapshot");
  }
  anchor["snapshot"] = snapshot;

  const written = JSON.stringify(anchor);
  if (utf8(written) > MAX_ANCHOR_BYTES) return bad(`anchor must be at most ${MAX_ANCHOR_BYTES} bytes written out`);
  return { ok: true, value: written };
}

export const utf8Bytes = utf8;
