import { randomBytes } from 'node:crypto';
import { link, mkdir, open, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Storage, StoredVersion, VersionMeta } from './storage.ts';

/*
 * Layout:
 *   DATA_DIR/secret                   random key
 *   DATA_DIR/artifacts/<id>/<n>       one JSON header line, then the raw HTML bytes
 *   DATA_DIR/tmp/                     staging area; contents are never read back
 *
 * Every file is fully written in tmp/ and then published atomically with rename() or link(),
 * so a killed process never leaves a partial file visible. No fsync: power loss is out of scope.
 */

// IDs become directory names, so anything else is rejected before touching the filesystem.
// Lower case only, because macOS filesystems are usually case-insensitive.
const ID_PATTERN = /^[0-9a-f]{32}$/;
const VERSION_FILE = /^[1-9][0-9]*$/;
// Larger than any header: a 200 code point title is at most 1200 bytes once JSON-escaped.
const HEADER_LIMIT = 4096;

function hasCode(error: unknown, ...codes: string[]): boolean {
  return codes.includes((error as NodeJS.ErrnoException).code ?? '');
}

/** Resolves to undefined instead of rejecting when the file or directory does not exist. */
async function ifPresent<T>(operation: Promise<T>): Promise<T | undefined> {
  try {
    return await operation;
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return undefined;
    throw error;
  }
}

function encode({ html, version, title, created_at }: StoredVersion): string {
  return `${JSON.stringify({ version, title, created_at })}\n${html}`;
}

export class FsStorage implements Storage {
  readonly #artifacts: string;
  readonly #tmp: string;
  readonly #secretPath: string;

  private constructor(dir: string) {
    this.#artifacts = join(dir, 'artifacts');
    this.#tmp = join(dir, 'tmp');
    this.#secretPath = join(dir, 'secret');
  }

  static async open(dir: string): Promise<FsStorage> {
    const storage = new FsStorage(dir);
    // Leftovers from a killed process. Safe because one process owns DATA_DIR at a time.
    await rm(storage.#tmp, { recursive: true, force: true });
    await mkdir(storage.#artifacts, { recursive: true });
    await mkdir(storage.#tmp, { recursive: true });
    await storage.#publishFile(storage.#secretPath, randomBytes(32));
    return storage;
  }

  async create(id: string, first: StoredVersion): Promise<boolean> {
    const target = this.#artifactPath(id);
    const staging = this.#tmpPath();
    await mkdir(staging);
    try {
      await writeFile(join(staging, String(first.version)), encode(first));
      await rename(staging, target);
      return true;
    } catch (error) {
      if (hasCode(error, 'EEXIST', 'ENOTEMPTY')) return false;
      throw error;
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }

  async append(id: string, next: StoredVersion): Promise<boolean> {
    return this.#publishFile(join(this.#artifactPath(id), String(next.version)), encode(next));
  }

  async latestVersion(id: string): Promise<number | undefined> {
    if (!ID_PATTERN.test(id)) return undefined;
    const names = await ifPresent(readdir(this.#artifactPath(id)));
    let latest: number | undefined;
    for (const name of names ?? []) {
      if (VERSION_FILE.test(name)) latest = Math.max(latest ?? 0, Number(name));
    }
    return latest;
  }

  async read(id: string, version: number): Promise<StoredVersion | undefined> {
    if (!ID_PATTERN.test(id)) return undefined;
    const data = await ifPresent(readFile(join(this.#artifactPath(id), String(version))));
    if (!data) return undefined;
    const end = data.indexOf('\n');
    const meta = JSON.parse(data.toString('utf8', 0, end)) as VersionMeta;
    return { ...meta, html: data.toString('utf8', end + 1) };
  }

  async readMeta(id: string, version: number): Promise<VersionMeta | undefined> {
    if (!ID_PATTERN.test(id)) return undefined;
    const file = await ifPresent(open(join(this.#artifactPath(id), String(version)), 'r'));
    if (!file) return undefined;
    try {
      const buffer = Buffer.alloc(HEADER_LIMIT);
      const { bytesRead } = await file.read(buffer, 0, HEADER_LIMIT, 0);
      const head = buffer.subarray(0, bytesRead);
      return JSON.parse(head.toString('utf8', 0, head.indexOf('\n'))) as VersionMeta;
    } finally {
      await file.close();
    }
  }

  secret(): Promise<Buffer> {
    return readFile(this.#secretPath);
  }

  #artifactPath(id: string): string {
    if (!ID_PATTERN.test(id)) throw new Error('unsupported artifact id');
    return join(this.#artifacts, id);
  }

  #tmpPath(): string {
    return join(this.#tmp, randomBytes(16).toString('hex'));
  }

  /** Atomic create-if-absent: link() fails when the target exists, unlike rename(). */
  async #publishFile(target: string, data: string | Buffer): Promise<boolean> {
    const staging = this.#tmpPath();
    try {
      await writeFile(staging, data);
      await link(staging, target);
      return true;
    } catch (error) {
      if (hasCode(error, 'EEXIST')) return false;
      throw error;
    } finally {
      await rm(staging, { force: true });
    }
  }
}
