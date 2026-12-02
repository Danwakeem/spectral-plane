import { randomBytes, randomUUID } from 'node:crypto';
import { link, mkdir, open, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Storage, VersionMeta, VersionRecord } from './storage.ts';

/**
 * Only IDs of this shape ever reach the filesystem. It rules out path traversal, and being
 * lower-case only it cannot alias another ID on a case-insensitive filesystem.
 */
const STORABLE_ID = /^[0-9a-f]{32}$/;
const VERSION_FILE = /^[1-9][0-9]*$/;

/**
 * Layout:
 *   <root>/artifacts/<id>/<version>   one JSON metadata line, then the raw HTML bytes
 *   <root>/cursor-secret
 *   <root>/tmp/                       scratch space for in-flight writes
 *
 * Every file is written completely under tmp/ and then published with a single atomic
 * rename or link, so a crash can leave stray temporaries but never a partial version.
 * There is deliberately no fsync: surviving power loss is not required.
 */
export class FsStorage implements Storage {
  readonly #artifacts: string;
  readonly #tmp: string;
  readonly #secretPath: string;

  private constructor(root: string) {
    this.#artifacts = join(root, 'artifacts');
    this.#tmp = join(root, 'tmp');
    this.#secretPath = join(root, 'cursor-secret');
  }

  static async open(root: string): Promise<FsStorage> {
    const storage = new FsStorage(root);
    await mkdir(storage.#artifacts, { recursive: true });
    // Leftovers of a killed process. Only one process uses a data directory at a time.
    await rm(storage.#tmp, { recursive: true, force: true });
    await mkdir(storage.#tmp, { recursive: true });
    return storage;
  }

  async create(id: string, record: VersionRecord): Promise<void> {
    if (!STORABLE_ID.test(id)) throw new Error(`unstorable artifact id: ${id}`);
    const staging = join(this.#tmp, randomUUID());
    await mkdir(staging);
    try {
      await writeFile(join(staging, '1'), encode(record), { flag: 'wx' });
      // Fails if the target exists and is not empty, so nothing is ever overwritten.
      await rename(staging, join(this.#artifacts, id));
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }

  async append(id: string, version: number, record: VersionRecord): Promise<boolean> {
    if (!STORABLE_ID.test(id)) throw new Error(`unstorable artifact id: ${id}`);
    return this.#publishFile(join(this.#artifacts, id, String(version)), encode(record));
  }

  async latestVersion(id: string): Promise<number | null> {
    if (!STORABLE_ID.test(id)) return null;
    const names = await ignoreMissing(readdir(join(this.#artifacts, id)));
    if (names === null) return null;
    let latest = 0;
    for (const name of names) {
      if (VERSION_FILE.test(name)) latest = Math.max(latest, Number(name));
    }
    return latest === 0 ? null : latest;
  }

  async read(id: string, version: number): Promise<VersionRecord | null> {
    if (!STORABLE_ID.test(id)) return null;
    const data = await ignoreMissing(readFile(join(this.#artifacts, id, String(version))));
    if (data === null) return null;
    const newline = data.indexOf(0x0a);
    return {
      ...decodeMeta(data.subarray(0, newline)),
      html: data.toString('utf8', newline + 1),
    };
  }

  /** Reads only the header line, so listing versions does not load their HTML. */
  async readMeta(id: string, version: number): Promise<VersionMeta | null> {
    if (!STORABLE_ID.test(id)) return null;
    const file = await ignoreMissing(open(join(this.#artifacts, id, String(version)), 'r'));
    if (file === null) return null;
    try {
      const chunks: Buffer[] = [];
      for (;;) {
        const chunk = Buffer.alloc(4096);
        const { bytesRead } = await file.read(chunk, 0, chunk.length);
        if (bytesRead === 0) throw new Error(`corrupt version file: ${id}/${version}`);
        const read = chunk.subarray(0, bytesRead);
        const newline = read.indexOf(0x0a);
        if (newline >= 0) {
          chunks.push(read.subarray(0, newline));
          return decodeMeta(Buffer.concat(chunks));
        }
        chunks.push(read);
      }
    } finally {
      await file.close();
    }
  }

  async secret(): Promise<Buffer> {
    const existing = await ignoreMissing(readFile(this.#secretPath));
    if (existing !== null) return existing;
    await this.#publishFile(this.#secretPath, randomBytes(32));
    return readFile(this.#secretPath);
  }

  /** Atomically creates `path` with `data`; false if it already exists. */
  async #publishFile(path: string, data: Buffer): Promise<boolean> {
    const temporary = join(this.#tmp, randomUUID());
    try {
      await writeFile(temporary, data, { flag: 'wx' });
      // link, unlike rename, refuses to replace an existing file: this is the compare-and-swap.
      await link(temporary, path);
      return true;
    } catch (error) {
      if (errorCode(error) === 'EEXIST') return false;
      throw error;
    } finally {
      await rm(temporary, { force: true });
    }
  }
}

function encode({ title, createdAt, html }: VersionRecord): Buffer {
  // JSON.stringify escapes newlines, so the first 0x0A always ends the header.
  return Buffer.from(`${JSON.stringify({ title, createdAt })}\n${html}`, 'utf8');
}

function decodeMeta(header: Buffer): VersionMeta {
  const { title, createdAt } = JSON.parse(header.toString('utf8')) as VersionMeta;
  return { title, createdAt };
}

function errorCode(error: unknown): unknown {
  return (error as NodeJS.ErrnoException | null)?.code;
}

async function ignoreMissing<T>(operation: Promise<T>): Promise<T | null> {
  try {
    return await operation;
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return null;
    throw error;
  }
}
