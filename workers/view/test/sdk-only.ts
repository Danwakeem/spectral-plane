// The headers only /_sdk/ files may carry, derived from assets/_headers and the
// viewer's own header set: whatever the /_sdk/* block adds that the viewer does
// not send. Nothing is listed by hand, so a header added to the block is covered.
import { CSP, SECURITY_HEADERS } from "../src/header-constants";

/** A header name the viewer never sends, or a shared name with the SDK's value. */
export interface SdkOnly {
  name: string;
  value: string | null;
}

export function sdkOnly(headersFile: string): SdkOnly[] {
  const viewer = new Map(
    [...SECURITY_HEADERS, ["Content-Security-Policy", CSP] as [string, string]].map(([n, v]) => [n.toLowerCase(), v.toLowerCase()]),
  );
  const rules: SdkOnly[] = [];
  for (const [, name, value] of headersFile.matchAll(/^ +([A-Za-z0-9-]+): (.*)$/gm)) {
    const key = name!.toLowerCase();
    if (!viewer.has(key)) rules.push({ name: key, value: null });
    else if (viewer.get(key) !== value!.toLowerCase()) rules.push({ name: key, value: value!.toLowerCase() });
  }
  if (rules.length === 0) throw new Error("no SDK-only header found in _headers");
  return rules;
}

/** The SDK-only headers among a response's, as "name: value". */
export function sdkLeaks(headers: Iterable<[string, unknown]>, rules: SdkOnly[]): string[] {
  return [...headers]
    .filter(([name, value]) =>
      rules.some(
        (rule) => rule.name === name.toLowerCase() && (rule.value === null || String(value).toLowerCase().includes(rule.value)),
      ),
    )
    .map(([name, value]) => `${name}: ${value}`);
}
