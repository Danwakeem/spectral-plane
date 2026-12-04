// Bundled in place of "node:console" and "console" (each wrangler config's
// "alias"). The real module copies the native functions as it loads, before any
// code of ours, so ./log-guard could not reach those copies. A name missing here
// fails the build.
const drop = () => {};

export default console;
export const Console = drop,
  assert = drop,
  clear = drop,
  context = drop,
  count = drop,
  countReset = drop,
  createTask = drop,
  debug = drop,
  dir = drop,
  dirxml = drop,
  error = drop,
  group = drop,
  groupCollapsed = drop,
  groupEnd = drop,
  info = drop,
  log = drop,
  profile = drop,
  profileEnd = drop,
  table = drop,
  time = drop,
  timeEnd = drop,
  timeLog = drop,
  timeStamp = drop,
  trace = drop,
  warn = drop;
