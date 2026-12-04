// The UI SDK versions the artifact origin serves under /_sdk/ (R-0003 §4).
// Publishing refuses a reference to any other. This is a help to publishers, not
// a security control: the viewer's CSP is what stops other scripts loading, and
// a URL assembled at run time is not seen here.

export const SDK_VERSIONS: readonly string[] = ["0.1.0-beta.23"];

/** The text with the usual ways of disguising a URL character undone. */
function decoded(html: string): string {
  let text = html;
  let before;
  let rounds = 0;
  do {
    before = text;
    text = text
      .replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/&#x0*([0-9a-f]{2});?/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/&#0*([0-9]{2,3})(?![0-9]);?/g, (_, code: string) => String.fromCharCode(Number(code)))
      .replace(/&commat;/g, "@")
      .replace(/&sol;/g, "/")
      .replace(/&percnt;/g, "%")
      .replace(/&period;/g, ".");
  } while (text !== before && ++rounds < 3);
  // URL parsers read a backslash as a slash; this also undoes JSON's "\/".
  return text.replaceAll("\\", "/").replace(/\/+/g, "/");
}

/**
 * True if the HTML names @ui-sdk/web at a version we do not serve: an explicit
 * other version anywhere, or a URL path with no version (which a CDN reads as
 * the latest). The package name alone, as in prose or an import specifier, passes.
 */
export function usesUnservedSdk(html: string): boolean {
  const text = decoded(html);
  // The name in any case; not a longer name such as @ui-sdk/web-extras.
  for (const match of text.matchAll(/(\/?)@ui-sdk\/web(?![a-z0-9._~-])/gi)) {
    const rest = text.slice(match.index + match[0].length);
    if (rest.startsWith("@")) {
      // The version is compared exactly: our paths are case-sensitive.
      const served = SDK_VERSIONS.some(
        // Nothing may follow that would make it a longer version or a range.
        (version) => rest.startsWith(`@${version}`) && !/^(?:[0-9a-z+_^~*|-]|\.[0-9a-z])/i.test(rest.slice(version.length + 1)),
      );
      if (!served) return true;
    } else if (match[1]) {
      return true;
    }
  }
  return false;
}
