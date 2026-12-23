// Every way we know of for a built-in module to print, or to look as if it could (T-0255). Both Workers have Node
// compatibility on through their compatibility date (2026-08-04 or later), with no flag naming it. The named imports are
// deliberate: built-ins load before any code of ours, the log guard included, so these are taken before it runs.
import { AsyncLocalStorage, createHook } from "node:async_hooks";
import * as inspector from "node:inspector";
import { createRequire } from "node:module";
import { stderr, stdout } from "node:process";
import { EventEmitter } from "node:events";
import { createWriteStream, writeFileSync, writeSync } from "node:fs";
import { WriteStream } from "node:tty";
import { debuglog, inspect, deprecate, debug as utilDebug, log as utilLog } from "node:util";

// Put together at run time, so that the bundler neither resolves nor aliases it.
const computed = ["node", "console"].join(":");
const builtin = (name) => process.getBuiltinModule(name);
const debugOn = () => (process.env.NODE_DEBUG = "spectral*");

/** Each prints `line` where no log guard is: log-guard-builtins.test.mjs holds that, path by path. */
export const printing = {
  stdoutNamedImport: (line) => stdout.write(line + "\n"),
  stderrNamedImport: (line) => stderr.write(line + "\n"),
  stdoutGlobal: (line) => process.stdout.write(line + "\n"),
  stderrGlobal: (line) => process.stderr.write(line + "\n"),
  stdoutUnfinishedLine: (line) => process.stdout.write(line),
  stdoutGetBuiltinModule: (line) => builtin("node:process").stdout.write(line + "\n"),
  rawDebug: (line) => process._rawDebug(line),
  maxListenersWarning: (line) => {
    const emitter = new EventEmitter().setMaxListeners(1);
    emitter.on(line, () => {}).on(line, () => {});
  },
  debuglog: (line) => (debugOn(), debuglog("spectrala")("%s", line)),
  utilDebug: (line) => (debugOn(), utilDebug("spectralb")("%s", line)),
  utilLog: (line) => utilLog(line),
  fsWriteStdout: (line) => writeSync(1, line + "\n"),
  fsWriteStderr: (line) => writeSync(2, line + "\n"),
  computedImport: async (line) => (await import(computed)).log(line),
  computedImportDefault: async (line) => (await import(computed)).default.error(line),
  getBuiltinModuleConsole: (line) => builtin(computed).log(line),
  getBuiltinModuleEveryMethod: (line) => {
    for (const methods of [builtin(computed), builtin(computed).default]) {
      for (const method of Object.values(methods)) {
        try {
          method(line, line);
        } catch {
          // Not a way to log.
        }
      }
    }
  },
  newConsoleOnStdout: (line) => new (builtin(computed).Console)(process.stdout).log(line),
  createRequireConsole: (line) => createRequire("/")(computed).error(line),
};

/** These close a stream, so they run after every other. They print without the guard too. */
export const closing = {
  fsStream: (line) => new Promise((done) => createWriteStream(null, { fd: 1 }).on("error", done).end(line + "\n", done)),
  stdoutEnd: (line) => process.stdout.end(line + "\n"),
};

/**
 * These print nothing in local workerd even without the guard. The uncaught ones are the platform's to record in
 * production (workers/view/README.md, "Not covered"): that nothing prints here says nothing about that.
 */
export const silent = {
  asyncLocalStorage: (line) => new AsyncLocalStorage().run(line, () => {}),
  asyncHook: () => createHook({ init() {} }).enable().disable(),
  timerThrow: (line) =>
    void setTimeout(() => {
      throw new Error(line);
    }),
  immediateThrow: (line) =>
    void setImmediate(() => {
      throw new Error(line);
    }),
  emitWarning: (line) => process.emitWarning(line),
  emitWarningError: (line) => process.emitWarning(new Error(line)),
  warningEvent: (line) => process.emit("warning", new Error(line)),
  deprecate: (line) => deprecate(() => {}, line)(),
  utilInspect: (line) => inspect({ line }),
  inspectorConsole: (line) => inspector.console.log(line),
  ttyWrite: (line) => new WriteStream(1).write(line),
  fsDevStdout: (line) => writeFileSync("/dev/stdout", line),
  processReport: (line) => process.report.writeReport(line),
  reportError: (line) => reportError(new Error(line)),
  uncaughtExceptionEvent: (line) => process.emit("uncaughtException", new Error(line)),
  errorEventUnhandled: (line) => queueMicrotask(() => new EventEmitter().emit("error", new Error(line))),
  microtaskThrow: (line) =>
    queueMicrotask(() => {
      throw new Error(line);
    }),
  nextTickThrow: (line) =>
    process.nextTick(() => {
      throw new Error(line);
    }),
  unhandledRejection: (line) => void Promise.reject(new Error(line)),
};
