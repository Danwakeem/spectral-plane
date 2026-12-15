// FDN-027, the whole rule set (R-0018 §12.1, T-0107). Run as: eslint --no-inline-config --max-warnings 0 workers/api/app/src
// --no-inline-config makes every eslint-disable comment ineffective: the rules cannot be suppressed in a file.
import babelParser from "@babel/eslint-parser";

const EFFECTS = "^use(Layout|Insertion)?Effect$";
const NO_EFFECTS = "FDN-027: no effects. Compute during render, act in an event handler, load through the router, use useSyncExternalStore or a ref callback.";
const NO_TIMERS = "FDN-027: no setTimeout or setInterval. Wait for the event, promise or state; use CSS for visual timing.";

const parser = (plugins) => ({
  parser: babelParser,
  parserOptions: { requireConfigFile: false, babelOptions: { babelrc: false, configFile: false, parserOpts: { plugins } } },
});

const rules = {
  // An effect hook imported by name from any package, used as a member (React.useEffect, R["useEffect"]), destructured or called by name.
  // (R-0018's no-restricted-imports is not used: with importNames it also refuses `import * as React`, which every shadcn component has.)
  "no-restricted-syntax": [
    "error",
    { selector: `ImportSpecifier[imported.name=/${EFFECTS}/]`, message: NO_EFFECTS },
    { selector: `ImportSpecifier[imported.value=/${EFFECTS}/]`, message: NO_EFFECTS },
    { selector: `MemberExpression[property.name=/${EFFECTS}/]`, message: NO_EFFECTS },
    { selector: `MemberExpression[computed=true][property.value=/${EFFECTS}/]`, message: NO_EFFECTS },
    { selector: `ObjectPattern > Property[key.name=/${EFFECTS}/]`, message: NO_EFFECTS },
    { selector: `CallExpression[callee.name=/${EFFECTS}/]`, message: NO_EFFECTS },
    // A timer reached through any object, such as `const g = globalThis; g.setTimeout(...)`, or taken out of one (T-0107 verification S1).
    { selector: "MemberExpression[property.name=/^set(Timeout|Interval)$/]", message: NO_TIMERS },
    { selector: "MemberExpression[computed=true][property.value=/^set(Timeout|Interval)$/]", message: NO_TIMERS },
    { selector: "ObjectPattern > Property[key.name=/^set(Timeout|Interval)$/]", message: NO_TIMERS },
    { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "DESIGN.md: never markup from a string." },
  ],
  "no-restricted-globals": [
    "error",
    { name: "setTimeout", message: NO_TIMERS },
    { name: "setInterval", message: NO_TIMERS },
  ],
  "no-restricted-properties": [
    "error",
    ...["window", "globalThis", "self"].flatMap((object) => ["setTimeout", "setInterval"].map((property) => ({ object, property, message: NO_TIMERS }))),
  ],
};

// Babel's parser, not typescript-eslint's: the repository's TypeScript is 7 (native), which has no JS API for typescript-eslint to load.
// A .ts file has no JSX (so `<T>(x) => …` is a generic arrow), a .tsx file has.
export default [
  { ignores: ["**/*.test.*", "**/test/**"] },
  { files: ["**/*.ts"], languageOptions: parser(["typescript"]), rules },
  { files: ["**/*.tsx"], languageOptions: parser(["jsx", "typescript"]), rules },
  // The comment library (R-0019 §7.1, T-0115) is plain JavaScript outside the app; the timer rule covers it too.
  { files: ["**/page-comments-lib.js"], languageOptions: parser([]), rules },
];
