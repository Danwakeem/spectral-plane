// The UI SDK versions the artifact origin serves under /_sdk/ (R-0003 §4).
//
// Publishing normalises the HTML as a browser or CDN would read it, then allows
// only one form of reference: every "ui-sdk/web" must be followed by
// "@<served version>/", and every "_sdk/" path by "@ui-sdk/web@<served version>/".
// This is a help to publishers, not a security control: a URL assembled by
// script, or written with JavaScript or CSS escapes, is not seen here. The
// viewer's CSP is what blocks scripts from anywhere else.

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
const dereferenced = (html: string) =>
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

// Names are found in any case; the version is compared exactly, as our paths are.
const served = (rest: string) => SDK_VERSIONS.some((version) => rest.startsWith(`@${version}/`));

function refused(text: string): boolean {
  for (const match of text.matchAll(/ui-sdk\/web/gi)) {
    if (!served(text.slice(match.index + match[0].length))) return true;
  }
  // "_sdk/" as the start of a path segment, so not "stripe_sdk/".
  for (const match of text.matchAll(/(?<![a-z0-9_-])_sdk\//gi)) {
    const rest = text.slice(match.index + match[0].length);
    const name = /^@ui-sdk\/web/i.exec(rest)?.[0];
    if (!name || !served(rest.slice(name.length))) return true;
  }
  return false;
}

// The URL standard's dot segments. "?" and "#" end a path; between "/"s a
// segment may hold anything else, spaces, quotes and "<" included.
const SINGLE_DOT = /^(?:\.|%2e)$/i;
const DOUBLE_DOT = /^(?:\.|%2e){2}$/i;
const SDK_DIRECTORY = /(?<![a-z0-9_-])_sdk$/i;

/**
 * Resolves dot segments as the URL standard's path state does, and judges each
 * segment as it joins the path, against what then precedes it. Where a URL ends
 * in a document is not known, so judging only the result would let a later ".."
 * hide what an earlier part resolved to.
 */
function refusedOnceResolved(url: string): boolean {
  for (const path of url.split(/[?#]/)) {
    const segments = path.split("/");
    const stack: string[] = [];
    for (const [index, segment] of segments.entries()) {
      // A ".." takes the segment before it away; neither kind of dot segment is kept.
      if (DOUBLE_DOT.test(segment)) stack.pop();
      if (DOUBLE_DOT.test(segment) || SINGLE_DOT.test(segment)) continue;
      // Percent-decoded only now: "%2F" does not separate segments for a URL parser.
      const read = decoded(segment);
      if (read === null) return true;
      // Only its end can take part in a reference with this segment; taking all of
      // it each time would cost the square of the document's length.
      const before = stack.at(-1)?.slice(-32);
      stack.push(read);
      if (before === undefined) continue;
      const slash = index < segments.length - 1 ? "/" : "";
      const pair = slashes(`${before}/${read}${slash}`);
      for (const match of pair.matchAll(/ui-sdk\/web/gi)) {
        if (!served(pair.slice(match.index + match[0].length))) return true;
      }
      // Under _sdk/ there is only our package. (An empty segment, a repeated
      // slash, is judged with the slashes collapsed.)
      if (SDK_DIRECTORY.test(before) && read && read.toLowerCase() !== "@ui-sdk" && refused(`_sdk/${slashes(read + slash)}`)) {
        return true;
      }
    }
  }
  return false;
}

// URL parsers drop tabs and newlines wherever they are.
const unbroken = (text: string) => text.replace(/[\t\n\r]/g, "");

/** True if publishing must be refused for what the HTML says about the SDK. */
export function usesUnservedSdk(html: string): boolean {
  const text = decoded(html);
  // Encoded too deeply to read: refused rather than guessed at.
  if (text === null) return true;
  if ([slashes(text), slashes(unbroken(text))].some(refused)) return true;
  // Resolve what a browser is given (character references read once, nothing
  // percent-decoded), and what a server might read (all decoded). Repeated
  // slashes are kept (a browser) and collapsed (a server).
  return [dereferenced(html), text].some((source) => {
    const url = unbroken(source).replaceAll("\\", "/");
    return refusedOnceResolved(url) || refusedOnceResolved(slashes(url));
  });
}
