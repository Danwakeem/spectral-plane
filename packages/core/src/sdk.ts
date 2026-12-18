// The UI SDK versions the artifact origin serves under /_sdk/ (R-0003 §4).
//
// Publishing keeps what may load or resolve an address (every tag, a script's and
// a style's contents, comments, everything after an <svg> or <math>, ...) and drops
// plain text outside them (loadingPositions below). What is kept is normalised as a
// browser or CDN would read it, then:
// - every "ui-sdk/web" must be followed by "@<served version>/";
// - every "_sdk/" path, on any host, must resolve to exactly a vendored file
//   (sdk-files.ts, the list the viewer serves), as the viewer reads a request:
//   no prefix, case folding, percent-decoding or collapsing of slashes.
// This is a help to publishers, not a security control: a URL assembled by
// script, or written with JavaScript or CSS escapes, is not seen here. The
// viewer's CSP is what blocks scripts from anywhere else.

import { LOOK_VERSIONS } from "./look";
import { SDK_FILES } from "./sdk-files";

export const SDK_VERSIONS: readonly string[] = ["0.1.0-beta.23"];

/** Every named HTML character reference that stands for an ASCII character. */
const NAMED: Record<string, string> = {
  Tab: "\t", NewLine: "\n", excl: "!", quot: '"', QUOT: '"', num: "#", dollar: "$", percnt: "%", amp: "&", AMP: "&",
  apos: "'", lpar: "(", rpar: ")", ast: "*", midast: "*", plus: "+", comma: ",", period: ".", sol: "/", colon: ":",
  semi: ";", lt: "<", LT: "<", equals: "=", gt: ">", GT: ">", quest: "?", commat: "@", lsqb: "[", lbrack: "[",
  bsol: "\\", rsqb: "]", rbrack: "]", Hat: "^", lowbar: "_", UnderBar: "_", grave: "`", DiacriticalGrave: "`",
  lbrace: "{", lcub: "{", verbar: "|", vert: "|", VerticalLine: "|", rbrace: "}", rcub: "}",
};
const REFERENCE = /&(?:#[Xx]0*([0-9a-fA-F]{1,6});?|#0*([0-9]{1,7});?|([A-Za-z]+);)/g;
const MAX_ROUNDS = 5;

const character = (code: number, original: string) => (code <= 0x10ffff ? String.fromCodePoint(code) : original);

/** One pass over the HTML character references, as an HTML parser makes. */
export const dereferenced = (html: string) =>
  html.replace(REFERENCE, (all, hex?: string, decimal?: string, name?: string) => {
    if (hex) return character(parseInt(hex, 16), all);
    if (decimal) return character(Number(decimal), all);
    return Object.hasOwn(NAMED, name!) ? NAMED[name!]! : all;
  });

/**
 * HTML character references decoded, then percent-escapes, until nothing
 * changes. null if it is still changing after MAX_ROUNDS.
 */
function decoded(html: string): string | null {
  let text = html;
  for (let round = 0; round <= MAX_ROUNDS; round++) {
    const next = dereferenced(text).replace(/%([0-9a-fA-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    if (next === text) return text;
    text = next;
  }
  return null;
}

// URL parsers read a backslash as a slash; this also undoes JSON's "\/".
const slashes = (text: string) => text.replaceAll("\\", "/").replace(/\/{2,}/g, "/");

// The packages served under /_sdk/: the UI SDK and our own default look (look.ts). Names are found in
// any case; the version is compared exactly, as our paths are.
const PACKAGES: readonly { name: RegExp; versions: readonly string[] }[] = [
  { name: /ui-sdk\/web/gi, versions: SDK_VERSIONS },
  { name: /speck\/look/gi, versions: LOOK_VERSIONS },
];
// Only the UI SDK's name is judged wherever it is written (a bare module specifier or an import map would
// resolve it); a stylesheet resolves nothing, so the look is judged only where it is a path under _sdk/.
const MENTIONED = PACKAGES.slice(0, 1);
const servedFor = (versions: readonly string[], rest: string) => versions.some((version) => rest.startsWith(`@${version}/`));
const SCOPES = new Set(["@ui-sdk", "@speck"]);

function refused(text: string): boolean {
  for (const { name, versions } of MENTIONED) {
    for (const match of text.matchAll(name)) {
      if (!servedFor(versions, text.slice(match.index + match[0].length))) return true;
    }
  }
  // "_sdk/" as the start of a path segment, so not "stripe_sdk/".
  for (const match of text.matchAll(/(?<![a-z0-9_-])_sdk\//gi)) {
    const rest = text.slice(match.index + match[0].length);
    let ok = false;
    for (const { name, versions } of PACKAGES) {
      const at = new RegExp(`^@${name.source}`, "i").exec(rest);
      if (at && servedFor(versions, rest.slice(at[0].length))) ok = true;
    }
    if (!ok) return true;
  }
  return false;
}

// The URL standard's dot segments. Between "/"s a segment may hold anything,
// spaces, quotes and "<" included. "?" and "#" are not treated as ending a path:
// where a URL starts and ends is unknown, and reading on only refuses more.
const SINGLE_DOT = /^(?:\.|%2e)$/i;
const DOUBLE_DOT = /^(?:\.|%2e){2}$/i;
const SDK_DIRECTORY = /(?<![a-z0-9_-])_sdk$/i;

/**
 * Resolves dot segments as the URL standard's path state does, and judges each
 * segment as it joins the path, against what then precedes it. Where a URL ends
 * in a document is not known, so judging only the result would let a later ".."
 * hide what an earlier part resolved to.
 */
function refusedOnceResolved(url: string): SdkRefusal | null {
  const segments = url.split("/");
  const stack: string[] = [];
  for (const [index, segment] of segments.entries()) {
    // A ".." takes the segment before it away; neither kind of dot segment is kept.
    if (DOUBLE_DOT.test(segment)) stack.pop();
    if (DOUBLE_DOT.test(segment) || SINGLE_DOT.test(segment)) continue;
    // Percent-decoded only now: "%2F" does not separate segments for a URL parser.
    const read = decoded(segment);
    if (read === null) return "decode_limit";
    // Only its end can take part in a reference with this segment; taking all of
    // it each time would cost the square of the document's length.
    const before = stack.at(-1)?.slice(-32);
    stack.push(read);
    if (before === undefined) continue;
    const slash = index < segments.length - 1 ? "/" : "";
    const pair = slashes(`${before}/${read}${slash}`);
    for (const { name, versions } of MENTIONED) {
      for (const match of pair.matchAll(name)) {
        if (!servedFor(versions, pair.slice(match.index + match[0].length))) return "reference";
      }
    }
    // Under _sdk/ there are only our packages. (An empty segment, a repeated
    // slash, is judged with the slashes collapsed.)
    if (SDK_DIRECTORY.test(before) && read && !SCOPES.has(read.toLowerCase()) && refused(`_sdk/${slashes(read + slash)}`)) {
      return "reference";
    }
  }
  return null;
}

// --- exact files under _sdk/ ---

const FILES = new Set(SDK_FILES);
/** No vendored path comes near this; it also bounds the work per occurrence. */
const REFERENCE_LIMIT = 2048;

// "_sdk" and a separator as they may be written: any case, percent-encoded any
// number of times, with the tabs and newlines a URL parser drops.
const written = (c: string) =>
  `(?:${c}|%(?:25)*(?:${[c.toLowerCase(), c.toUpperCase()].map((v) => v.charCodeAt(0).toString(16)).join("|")}))`;
const GAP = "[\\t\\n\\r]*";
const SDK_START = new RegExp(
  `(?:(?<![a-z0-9_-])|(?<=%2f|%5c))${[..."_sdk"].map(written).join(GAP)}${GAP}(?:/|\\\\|%(?:25)*(?:2f|5c))`,
  "gi",
);

// What can delimit a URL in HTML, CSS or script.
const DELIMITER = /[\s"'`()<>=]/;

// U+FFFD, the replacement character: in no vendored path.
const REPLACEMENT = String.fromCodePoint(0xfffd);

/**
 * Character references read once. One that stands for a delimiter is part of the
 * URL, not its end, so it becomes a character no vendored path holds.
 */
const sourceText = (html: string) =>
  html.replace(REFERENCE, (all) => {
    const c = dereferenced(all);
    if (c === all) return all;
    if (/^[\t\n\r]$/.test(c)) return "";
    return c.length === 1 && (DELIMITER.test(c) || c <= " ") ? REPLACEMENT : c;
  });

/**
 * True if the "_sdk/" reference starting at `at` is not exactly a vendored file.
 * What opened the URL says what ends it, besides "?" and "#".
 */
function unlisted(text: string, at: number): boolean {
  // The separator before it percent-encoded: not the path of a listed file.
  if (/%(?:25)*(?:2f|5c)$/i.test(text.slice(Math.max(0, at - 16), at))) return true;
  const floor = Math.max(0, at - REFERENCE_LIMIT);
  let open = at - 1;
  while (open >= floor && !DELIMITER.test(text[open]!)) open--;
  // Whitespace may lead a quoted or url() value.
  let mark = open;
  while (mark >= floor && /\s/.test(text[mark]!)) mark--;
  const opener = text[mark] ?? "";
  const quoted = opener === '"' || opener === "'" || opener === "`";
  const ends = quoted ? opener : opener === "(" ? ")" : text[open] === "=" ? "\\s>" : "\\s<";
  const rest = text.slice(at, at + REFERENCE_LIMIT);
  const end = new RegExp(`[?#${ends}]`).exec(rest)?.index;
  if (end === undefined && at + REFERENCE_LIMIT < text.length) return true;
  let reference = rest.slice(0, end);
  if (quoted) {
    // A quote itself escaped, as in JSON inside a string.
    if (text[mark - 1] === "\\" && reference.endsWith("\\")) reference = reference.slice(0, -1);
    // JSON's "\/" in a string; not in an attribute, where a browser reads "//".
    let before = mark - 1;
    while (before >= floor && /[\s\\]/.test(text[before]!)) before--;
    if (text[before] !== "=") reference = reference.replaceAll("\\/", "/");
  }
  // The viewer's own reading of a request path (workers/view/src/index.ts).
  return !FILES.has(new URL(`https://viewer.invalid/${reference}`).pathname);
}

function refersToUnlistedFile(html: string): boolean {
  const text = sourceText(html);
  for (const match of text.matchAll(SDK_START)) {
    if (unlisted(text, match.index)) return true;
  }
  return false;
}

// URL parsers drop tabs and newlines wherever they are.
const unbroken = (text: string) => text.replace(/[\t\n\r]/g, "");

export type SdkRefusal = "reference" | "decode_limit" | "old_origin";
// The viewer's address before speck.page: still reachable, but its CSP does not
// allow SDK files from it, so a URL naming it would never load.
const OLD_ORIGIN_SDK = /spectral-view\.spectral-plane\.workers\.dev\.?(?::\d*)?\/_sdk\//i;
export const SDK_DECODE_ROUNDS = MAX_ROUNDS;

// --- loading positions (T-0162) ---

// Elements whose content is kept (judged as a loading position): a script and a
// style load, and the others hold raw text a browser does not tokenize as markup.
// Their content is kept, not dropped, so that this scanner never has to be right
// about how a browser treats them.
const RAW_CONTENT = new Set(["script", "style", "title", "textarea", "xmp", "iframe", "noembed", "noframes", "noscript"]);
const TAG_START = /<[A-Za-z/!?]/g;
const ASCII_SPACE = /[\t\n\f\r ]/;
const LETTER = /[A-Za-z]/;

/**
 * Where the construct opened at `at` ends: just after its closing ">". It fails
 * closed: where it is not sure, it returns the length of the document, so the
 * rest is kept and judged as a loading position.
 * - A "<!--" comment ends at "-->" (counted from the second dash of "<!--", so
 *   "<!-->" and "<!--->" are empty comments) or at "--!>"; a nested "<!--" changes
 *   nothing; unterminated, it runs on.
 * - Another "<!" or "<?" construct, or "</" without a letter, ends at its first ">".
 * - A tag is read attribute by attribute as a browser's tokenizer does: a quote
 *   opens a value only right after "=" (and spaces), an unquoted value ends at
 *   a space or ">". An "=" that does not follow an attribute name (the start of
 *   a name, in a browser) is not understood: the rest is kept.
 */
function tagEnd(html: string, at: number): number {
  const length = html.length;
  if (html.startsWith("<!--", at)) {
    // "-->" is searched from at + 2, so "<!-->" and "<!--->" (a browser's abrupt
    // closing of an empty comment) end at once. "--!>" only counts from at + 4:
    // "<!---!>" does not end a comment in a browser.
    const a = html.indexOf("-->", at + 2);
    const b = html.indexOf("--!>", at + 4);
    if (a < 0 && b < 0) return length;
    return a >= 0 && (b < 0 || a < b) ? a + 3 : b + 4;
  }
  let i = at + (html[at + 1] === "/" ? 2 : 1);
  if (!LETTER.test(html[i] ?? "")) {
    const end = html.indexOf(">", at);
    return end < 0 ? length : end + 1;
  }
  while (i < length && !ASCII_SPACE.test(html[i]!) && html[i] !== "/" && html[i] !== ">") i++;
  let named = false;
  while (i < length) {
    const c = html[i]!;
    if (c === ">") return i + 1;
    if (c === "=") {
      if (!named) return length;
      i++;
      while (i < length && ASCII_SPACE.test(html[i]!)) i++;
      const quote = html[i];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, i + 1);
        if (close < 0) return length;
        i = close + 1;
      } else {
        while (i < length && !ASCII_SPACE.test(html[i]!) && html[i] !== ">") i++;
      }
      named = false;
      continue;
    }
    if (ASCII_SPACE.test(c)) {
      // A name may be followed by spaces and then its "=".
      while (i < length && ASCII_SPACE.test(html[i]!)) i++;
      if (html[i] !== "=") named = false;
      continue;
    }
    named = c !== "/";
    i++;
  }
  return length;
}

/**
 * The HTML with the text a person reads taken out (each run of it becomes one
 * space), so that what is left is what is judged: every tag with its attributes,
 * every comment and declaration, and the content of script, style, title,
 * textarea, xmp, iframe, noembed, noframes and noscript, each to its own end tag.
 * Only a run of text outside all of these is dropped. The scanner builds no tree
 * and does not claim to match every browser; it keeps more when it is unsure:
 * from the first <svg> or <math> start tag, <plaintext>, an unterminated
 * construct, an "=" it cannot place, or a script holding "<!--", the rest of the
 * document is kept. This is a help to publishers; the viewer's CSP is the control.
 */
export function loadingPositions(html: string): string {
  const parts: string[] = [];
  let at = 0;
  while (at < html.length) {
    TAG_START.lastIndex = at;
    const found = TAG_START.exec(html);
    if (!found) {
      parts.push(" ");
      break;
    }
    if (found.index > at) parts.push(" ");
    const name = /^<([A-Za-z][^\t\n\f\r />]*)/.exec(html.slice(found.index, found.index + 64))?.[1]?.toLowerCase();
    if (name === "svg" || name === "math" || name === "plaintext") {
      parts.push(html.slice(found.index));
      break;
    }
    let end = tagEnd(html, found.index);
    parts.push(html.slice(found.index, end));
    if (name && RAW_CONTENT.has(name) && html[end - 1] === ">") {
      const close = new RegExp(`</${name}(?=[\\t\\n\\f\\r />])`, "gi");
      close.lastIndex = end;
      const stop = close.exec(html)?.index ?? html.length;
      const content = html.slice(end, stop);
      // A script that opens a comment may hide its own end tag from a browser.
      if (stop === html.length || (name === "script" && content.includes("<!--"))) {
        parts.push(html.slice(end));
        break;
      }
      parts.push(content);
      end = stop;
    }
    at = end;
  }
  return parts.join("");
}

/** Why publishing must be refused for what the HTML says about the SDK, or null. */
export function sdkRefusal(page: string): SdkRefusal | null {
  const html = loadingPositions(page);
  const text = decoded(html);
  // Encoded too deeply to read: refused rather than guessed at.
  if (text === null) return "decode_limit";
  if ([slashes(text), slashes(unbroken(text))].some(refused)) return "reference";
  if (OLD_ORIGIN_SDK.test(slashes(unbroken(text)))) return "old_origin";
  // Resolve what a browser is given (character references read once, nothing
  // percent-decoded), and what a server might read (all decoded). Repeated
  // slashes are kept (a browser) and collapsed (a server).
  for (const source of [dereferenced(html), text]) {
    const url = unbroken(source).replaceAll("\\", "/");
    const refusal = refusedOnceResolved(url) ?? refusedOnceResolved(slashes(url));
    if (refusal) return refusal;
  }
  return refersToUnlistedFile(html) ? "reference" : null;
}
