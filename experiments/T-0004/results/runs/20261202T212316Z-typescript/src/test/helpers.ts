import { spawn, type ChildProcessByStdio } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import type { TestContext } from "node:test";
import { fileURLToPath } from "node:url";

export async function tempDir(t: TestContext): Promise<string> {
  // Inside the build output (.test-build/), so tests write nothing outside the project.
  const dir = await mkdtemp(fileURLToPath(new URL("../data-", import.meta.url)));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

type Child = ChildProcessByStdio<Writable, Readable, Readable>;

function run(t: TestContext, script: string, env: Record<string, string>): Child {
  const path = fileURLToPath(new URL(`../src/${script}`, import.meta.url));
  const child = spawn(process.execPath, [path], { env: { ...process.env, ...env }, stdio: "pipe" });
  t.after(() => void child.kill("SIGKILL"));
  return child;
}

export function exited(child: Child): Promise<number | null> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(child.exitCode);
  return new Promise((resolve) => child.once("exit", resolve));
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => server.close(resolve));
  return port;
}

export async function startHttp(t: TestContext, dataDir: string) {
  const port = await freePort();
  const child = run(t, "http-main.js", { PORT: String(port), DATA_DIR: dataDir });
  await new Promise<void>((resolve, reject) => {
    child.stderr.once("data", () => resolve());
    child.once("exit", () => reject(new Error("server exited during startup")));
  });
  const url = `http://127.0.0.1:${port}`;
  const request = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(url + path, {
      method,
      headers,
      body: body === undefined || typeof body === "string" ? body : JSON.stringify(body),
    });
    const text = await response.text();
    return {
      status: response.status,
      etag: response.headers.get("etag"),
      type: response.headers.get("content-type"),
      text,
      body: text === "" ? undefined : JSON.parse(text),
    };
  };
  const kill = async () => {
    child.kill("SIGKILL");
    await exited(child);
  };
  return { child, request, kill };
}

export function startMcp(t: TestContext, dataDir: string) {
  const child = run(t, "mcp-main.js", { DATA_DIR: dataDir });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const send = (message: unknown) => {
    child.stdin.write(`${typeof message === "string" ? message : JSON.stringify(message)}\n`);
  };
  const receive = async (): Promise<any> => {
    const { value, done } = await lines.next();
    if (done) throw new Error("MCP server closed its output");
    return JSON.parse(value);
  };
  let nextId = 0;
  const rpc = async (method: string, params?: unknown) => {
    const id = ++nextId;
    send({ jsonrpc: "2.0", id, method, params });
    const response = await receive();
    if (response.id !== id) throw new Error(`unexpected response ${JSON.stringify(response)}`);
    return response;
  };
  const call = async (name: string, args: unknown) => (await rpc("tools/call", { name, arguments: args })).result;
  return { child, send, receive, rpc, call };
}
