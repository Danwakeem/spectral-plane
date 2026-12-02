import { randomBytes } from "node:crypto";
import { link, mkdir, open, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { AppendResult, Storage, StoredSummary, StoredVersion } from "./storage.js";

// Lower case only: macOS file systems are usually case-insensitive, and this also keeps
// caller-supplied ids from escaping the data directory.
const STORABLE_ID = /^[a-z0-9_-]{8,64}$/;
const VERSION_FILE = /^([1-9][0-9]*)\.v$/;
// Comfortably larger than the biggest possible header line (a 200 code point title).
const HEADER_BYTES = 8192;

/**
 * Layout:
 *   DATA_DIR/cursor.key
 *   DATA_DIR/artifacts/<id>/<n>.v   one JSON header line, then the raw UTF-8 html
 *   DATA_DIR/tmp/                   files being written
 *
 * Everything is written in full under tmp/ and then moved into place with one atomic
 * system call, so a crash leaves either the whole record or nothing. No fsync: surviving
 * power loss is not required.
 */
export class FsStorage implements Storage {
  private readonly artifacts: string;
  private readonly tmp: string;
  private readonly key: Buffer;

  private constructor(root: string, key: Buffer) {
    this.artifacts = join(root, "artifacts");
    this.tmp = join(root, "tmp");
    this.key = key;
  }

  static async open(dataDir: string): Promise<FsStorage> {
    const root = resolve(dataDir);
    const tmp = join(root, "tmp");
    // Leftovers from an interrupted write were never acknowledged.
    await rm(tmp, { recursive: true, force: true });
    await mkdir(tmp, { recursive: true });
    await mkdir(join(root, "artifacts"), { recursive: true });

    const keyPath = join(root, "cursor.key");
    const candidate = join(tmp, "cursor.key");
    await writeFile(candidate, randomBytes(32), { mode: 0o600 });
    try {
      await link(candidate, keyPath); // keeps an existing key
    } catch (error) {
      if (!hasCode(error, "EEXIST")) throw error;
    }
    await rm(candidate);
    return new FsStorage(root, await readFile(keyPath));
  }

  cursorKey(): Buffer {
    return this.key;
  }

  async create(id: string, first: StoredVersion): Promise<void> {
    if (!STORABLE_ID.test(id)) throw new Error("unstorable artifact id");
    const staging = join(this.tmp, randomBytes(12).toString("hex"));
    await mkdir(staging);
    try {
      await writeFile(join(staging, "1.v"), serialize(first));
      // Fails if the target exists, because an artifact directory is never empty.
      await rename(staging, join(this.artifacts, id));
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }

  async latestVersion(id: string): Promise<number | null> {
    if (!STORABLE_ID.test(id)) return null;
    let names: string[];
    try {
      names = await readdir(join(this.artifacts, id));
    } catch (error) {
      if (hasCode(error, "ENOENT")) return null;
      throw error;
    }
    let latest = 0;
    for (const name of names) {
      const match = VERSION_FILE.exec(name);
      if (match) latest = Math.max(latest, Number(match[1]));
    }
    return latest === 0 ? null : latest;
  }

  async read(id: string, version: number): Promise<StoredVersion> {
    const data = await readFile(this.path(id, version));
    const newline = data.indexOf(0x0a);
    const header = JSON.parse(data.toString("utf8", 0, newline)) as StoredSummary;
    return { ...header, html: data.toString("utf8", newline + 1) };
  }

  async readSummary(id: string, version: number): Promise<StoredSummary> {
    const file = await open(this.path(id, version), "r");
    try {
      const buffer = Buffer.alloc(HEADER_BYTES);
      const { bytesRead } = await file.read(buffer, 0, HEADER_BYTES, 0);
      const head = buffer.subarray(0, bytesRead);
      return JSON.parse(head.toString("utf8", 0, head.indexOf(0x0a))) as StoredSummary;
    } finally {
      await file.close();
    }
  }

  async append(id: string, expectedVersion: number, next: StoredVersion): Promise<AppendResult | null> {
    const current = await this.latestVersion(id);
    if (current === null) return null;
    if (current !== expectedVersion) return { ok: false, currentVersion: current };

    const staging = join(this.tmp, randomBytes(12).toString("hex"));
    try {
      await writeFile(staging, serialize(next));
      // link() refuses to replace an existing file, which makes it the compare-and-swap:
      // of all writers that saw `expectedVersion`, exactly one creates the next file.
      await link(staging, this.path(id, expectedVersion + 1));
    } catch (error) {
      if (!hasCode(error, "EEXIST")) throw error;
      return { ok: false, currentVersion: (await this.latestVersion(id))! };
    } finally {
      await rm(staging, { force: true });
    }
    return { ok: true };
  }

  private path(id: string, version: number): string {
    if (!STORABLE_ID.test(id)) throw new Error("unstorable artifact id");
    return join(this.artifacts, id, `${version}.v`);
  }
}

function serialize({ html, version, title, created_at }: StoredVersion): string {
  return `${JSON.stringify({ version, title, created_at })}\n${html}`;
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && (error as NodeJS.ErrnoException).code === code;
}
