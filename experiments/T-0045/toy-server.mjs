#!/usr/bin/env node
// T-0045 experiment: a toy MCP server over stdio, written by hand with no dependency, so that every
// byte it receives and sends is in the log. It never touches the network.
//
//   TOY_ERA=modern  answers `server/discover` (MCP revision 2026-07-28) and offers the tasks extension.
//   TOY_ERA=legacy  refuses `server/discover` and answers `initialize` (revision 2025-11-25).
//   TOY_LOG=<file>  where the log goes (one JSON object a line: time, direction, message).
//   TOY_TASK_MS     how long the task of `wait_for_answer` stays `working` (default 20000).
//   TOY_POKE_MS     how long after `poke` returns the unrequested notifications are sent (default 5000).
//
// Tools:
//   wait_for_answer  answered with a task when the client says it follows tasks; plain result otherwise.
//   poke             returns at once, then the server sends, unasked: notifications/resources/updated,
//                    notifications/resources/list_changed, notifications/tools/list_changed,
//                    notifications/message and notifications/claude/channel.
//
// This is an experiment, not product code: it uses timers on purpose.

import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const ERA = process.env.TOY_ERA === "legacy" ? "legacy" : "modern";
const LOG = process.env.TOY_LOG ?? "/dev/null";
const TASK_MS = Number(process.env.TOY_TASK_MS ?? 20000);
const POKE_MS = Number(process.env.TOY_POKE_MS ?? 5000);
const TASKS_EXT = "io.modelcontextprotocol/tasks";
const SERVER_INFO = { name: "toy", version: "0.0.1" };
const RESOURCE = "toy://inbox";

const log = (dir, message) =>
  appendFileSync(LOG, JSON.stringify({ t: new Date().toISOString(), era: ERA, dir, message }) + "\n");
const send = (message) => {
  log("out", message);
  process.stdout.write(JSON.stringify(message) + "\n");
};
const modern = (result) =>
  ERA === "modern"
    ? { resultType: "complete", ...result, _meta: { "io.modelcontextprotocol/serverInfo": SERVER_INFO } }
    : result;
const reply = (id, result) => send({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => send({ jsonrpc: "2.0", id, error: { code, message } });
const notify = (method, params) => send({ jsonrpc: "2.0", method, params });

const tools = [
  {
    name: "wait_for_answer",
    description: "Wait until the founder answers the question. The answer arrives later.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "poke",
    description: "Returns at once. A few seconds later the server sends several notifications by itself.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
];
const capabilities = {
  tools: { listChanged: true },
  resources: { subscribe: true, listChanged: true },
  ...(ERA === "legacy"
    ? { logging: {}, experimental: { "claude/channel": {} } }
    : { extensions: { [TASKS_EXT]: {} } }),
};

const tasks = new Map(); // taskId -> creation time in ms
let listenId; // the id of an open subscriptions/listen request, if the client opened one
const taskState = (taskId) => {
  const created = tasks.get(taskId);
  const done = Date.now() - created >= TASK_MS;
  return {
    taskId,
    status: done ? "completed" : "working",
    createdAt: new Date(created).toISOString(),
    lastUpdatedAt: new Date().toISOString(),
    ttlMs: null,
    pollIntervalMs: 2000,
    ...(done
      ? { result: { content: [{ type: "text", text: "TOY-ANSWER-7421: the founder answered yes." }] } }
      : { statusMessage: "nobody has answered yet" }),
  };
};

const poke = () => {
  const sub = listenId === undefined ? {} : { _meta: { "io.modelcontextprotocol/subscriptionId": listenId } };
  notify("notifications/resources/updated", { uri: RESOURCE, ...sub });
  notify("notifications/resources/list_changed", { ...sub });
  notify("notifications/tools/list_changed", { ...sub });
  if (ERA === "legacy") {
    notify("notifications/message", { level: "warning", logger: "toy", data: "TOY-LOG-5519: the inbox changed" });
    notify("notifications/claude/channel", { content: "TOY-CHANNEL-3382: the inbox changed", meta: { kind: "test" } });
  }
};

const handle = (message) => {
  const { id, method, params } = message;
  if (method === undefined || id === undefined) return; // a response or a notification from the client
  const offersTasks =
    params?._meta?.["io.modelcontextprotocol/clientCapabilities"]?.extensions?.[TASKS_EXT] !== undefined;
  switch (method) {
    case "server/discover":
      if (ERA === "legacy") return fail(id, -32601, "Method not found");
      return reply(id, modern({ supportedVersions: ["2026-07-28"], capabilities, ttlMs: 60000, cacheScope: "private" }));
    case "initialize":
      if (ERA === "modern") return fail(id, -32601, "Method not found");
      return reply(id, { protocolVersion: "2025-11-25", capabilities, serverInfo: SERVER_INFO });
    case "ping":
      return reply(id, {});
    case "tools/list":
      return reply(id, modern({ tools, ttlMs: 60000, cacheScope: "private" }));
    case "resources/list":
      return reply(
        id,
        modern({ resources: [{ uri: RESOURCE, name: "inbox", mimeType: "text/plain" }], ttlMs: 60000, cacheScope: "private" }),
      );
    case "resources/templates/list":
      return reply(id, modern({ resourceTemplates: [], ttlMs: 60000, cacheScope: "private" }));
    case "resources/read":
      return reply(
        id,
        modern({ contents: [{ uri: RESOURCE, mimeType: "text/plain", text: "TOY-RESOURCE-9904" }], ttlMs: 0, cacheScope: "private" }),
      );
    case "resources/subscribe":
    case "resources/unsubscribe":
    case "logging/setLevel":
      return reply(id, {});
    case "prompts/list":
      return reply(id, modern({ prompts: [], ttlMs: 60000, cacheScope: "private" }));
    case "subscriptions/listen":
      // Left open on purpose: the acknowledgement goes out, and the result would only come when the stream closes.
      listenId = id;
      return notify("notifications/subscriptions/acknowledged", {
        _meta: { "io.modelcontextprotocol/subscriptionId": id },
      });
    case "tools/call":
      if (params?.name === "poke") {
        setTimeout(poke, POKE_MS);
        return reply(id, modern({ content: [{ type: "text", text: "poked" }] }));
      }
      if (params?.name === "wait_for_answer") {
        if (!offersTasks)
          return reply(id, modern({ content: [{ type: "text", text: "TOY-NO-TASKS: this call did not offer tasks." }] }));
        const taskId = `toy-${tasks.size + 1}`;
        tasks.set(taskId, Date.now());
        return reply(id, { ...taskState(taskId), resultType: "task", _meta: { "io.modelcontextprotocol/serverInfo": SERVER_INFO } });
      }
      return fail(id, -32602, "Unknown tool");
    case "tasks/get":
      if (!tasks.has(params?.taskId)) return fail(id, -32602, "Unknown task");
      return reply(id, modern(taskState(params.taskId)));
    case "tasks/cancel":
      return reply(id, modern({}));
    default:
      return fail(id, -32601, "Method not found");
  }
};

log("start", { pid: process.pid, TASK_MS, POKE_MS });
createInterface({ input: process.stdin }).on("line", (line) => {
  if (line.trim() === "") return;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return log("bad", line);
  }
  log("in", message);
  handle(message);
});
process.stdin.on("end", () => {
  log("end", {});
  process.exit(0);
});
