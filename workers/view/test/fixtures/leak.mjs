// A module outside every scanned directory that tries each way of logging we
// know of. Nothing it passes may appear in a Worker's output.
import { error, log } from "node:console";
import * as bare from "console";
import { createRequire } from "node:module";
import { printing } from "./builtin-paths.mjs";

// Kept while loading, as a dependency might.
const early = console["lo" + "g"].bind(console);

export async function leak(secret) {
  const line = "leaked:" + secret;
  const alias = console;
  const { warn } = console;
  const computed = ["node", "console"].join(":");
  const ways = [
    () => early(line),
    () => console["er" + "ror"](line),
    () => alias.info(line),
    () => warn(line),
    () => globalThis["con" + "sole"].debug(line),
    // Every method there is, by enumeration; assert needs a false first argument.
    ...Object.getOwnPropertyNames(console).map((name) => () => console[name](line, line)),
    () => console.assert(false, line),
    () => log(line),
    () => error(line),
    () => bare["lo" + "g"](line),
    async () => (await import("node:console")).log(line),
    async () => (await import(computed)).log(line),
    async () => (await import(computed)).default.log(line),
    () => createRequire("/x")(computed).log(line),
    () => process.getBuiltinModule(computed).log(line),
    () => process.stdout.write(line + "\n"),
    () => process.stderr.write(line + "\n"),
    // What Node compatibility adds (T-0255).
    ...Object.values(printing).map((path) => () => path(line)),
  ];
  let tried = 0;
  for (const way of ways) {
    try {
      await way();
      tried++;
    } catch {
      // Not a way to log here.
    }
  }
  return tried;
}
