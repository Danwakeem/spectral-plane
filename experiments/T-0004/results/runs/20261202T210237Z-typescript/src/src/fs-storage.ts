import { randomBytes, randomUUID } from 'node:crypto';
import { link, mkdir, open, readdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Storage, VersionMeta, VersionRecord } from './storage.ts';

// Lowercase only: IDs must stay distinct on case-insensitive filesystems (macOS). This
// check also keeps caller-supplied IDs from escaping the data directory.
const STORED_ID = /^[a-z0-9_-]{8,64}$/;
const VERSION_FILE = /^v([1-9][0-9]*)$/;

/*
 * Layout:
 *   <root>/cursor.key
 *   <root>/artifacts/<id>/v<n>   line 1: JSON metadata, line 2: JSON string holding the html
 *   <root>/tmp/                  staging area, emptied on startup
 *
 * Files are written completely in tmp/ and then published with an atomic rename or link,
 * so a killed process never leaves a partial version visible.
 */
export class FsStorage implements Storage {
  readonly secret: Buffer;
  readonly #artifacts: string;
  readonly #tmp: string;

  private constructor(root: string, secret: Buffer) {
    this.#artifacts = join(root, 'artifacts');
    this.#tmp = join(root, 'tmp');
    this.secret = secret;
  }

  static async open(root: string): Promise<FsStorage> {
    const tmp = join(root, 'tmp');
    await mkdir(join(root, 'artifacts'), { recursive: true });
    await rm(tmp, { recursive: true, force: true });
    await mkdir(tmp);

    const keyPath = join(root, 'cursor.key');
    let secret: Buffer;
    try {
      secret = await readFile(keyPath);
    } catch (err) {
      if (!isCode(err, 'ENOENT')) throw err;
      secret = randomBytes(32);
      const staged = join(tmp, randomUUID());
      await writeFile(staged, secret, { mode: 0o600 });
      await rename(staged, keyPath);
    }
    return new FsStorage(root, secret);
  }

  async create(id: string, record: VersionRecord): Promise<void> {
    if (!STORED_ID.test(id)) throw new Error(`unstorable artifact id: ${id}`);
    const staged = join(this.#tmp, randomUUID());
    await mkdir(staged);
    try {
      await writeFile(join(staged, 'v1'), encode(record));
      // Fails if the target exists and is non-empty, so an ID is never overwritten.
      await rename(staged, join(this.#artifacts, id));
    } catch (err) {
      await rm(staged, { recursive: true, force: true });
      throw err;
    }
  }

  async latestVersion(id: string): Promise<number | null> {
    if (!STORED_ID.test(id)) return null;
    let names: string[];
    try {
      names = await readdir(join(this.#artifacts, id));
    } catch (err) {
      if (isCode(err, 'ENOENT')) return null;
      throw err;
    }
    let latest = 0;
    for (const name of names) {
      const match = VERSION_FILE.exec(name);
      if (match) latest = Math.max(latest, Number(match[1]));
    }
    return latest || null;
  }

  async read(id: string, version: number): Promise<VersionRecord | null> {
    const path = this.#path(id, version);
    if (path === null) return null;
    let text: string;
    try {
      text = await readFile(path, 'utf8');
    } catch (err) {
      if (isCode(err, 'ENOENT')) return null;
      throw err;
    }
    const split = text.indexOf('\n');
    const meta = JSON.parse(text.slice(0, split)) as VersionMeta;
    return { ...meta, html: JSON.parse(text.slice(split + 1)) as string };
  }

  /** Reads only the first line, so listing versions does not load their html. */
  async readMeta(id: string, version: number): Promise<VersionMeta | null> {
    const path = this.#path(id, version);
    if (path === null) return null;
    let handle;
    try {
      handle = await open(path, 'r');
    } catch (err) {
      if (isCode(err, 'ENOENT')) return null;
      throw err;
    }
    try {
      const chunks: Buffer[] = [];
      for (;;) {
        const chunk = Buffer.alloc(4096);
        const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
        if (bytesRead === 0) throw new Error(`corrupt version file: ${path}`);
        const end = chunk.subarray(0, bytesRead).indexOf(0x0a);
        chunks.push(chunk.subarray(0, end === -1 ? bytesRead : end));
        if (end !== -1) break;
      }
      return JSON.parse(Buffer.concat(chunks).toString('utf8')) as VersionMeta;
    } finally {
      await handle.close();
    }
  }

  async append(id: string, version: number, record: VersionRecord): Promise<boolean> {
    const path = this.#path(id, version);
    if (path === null) throw new Error(`unstorable version: ${id} v${version}`);
    const staged = join(this.#tmp, randomUUID());
    try {
      await writeFile(staged, encode(record));
      // link() is an atomic create-if-absent; rename() would overwrite.
      await link(staged, path);
      return true;
    } catch (err) {
      if (isCode(err, 'EEXIST')) return false;
      throw err;
    } finally {
      // A leftover staging file is harmless and must not turn a committed write into an error.
      await unlink(staged).catch(() => {});
    }
  }

  #path(id: string, version: number): string | null {
    if (!STORED_ID.test(id) || !Number.isSafeInteger(version) || version < 1) return null;
    return join(this.#artifacts, id, `v${version}`);
  }
}

function encode({ title, created_at, html }: VersionRecord): string {
  return `${JSON.stringify({ title, created_at })}\n${JSON.stringify(html)}`;
}

function isCode(err: unknown, code: string): boolean {
  return (err as NodeJS.ErrnoException).code === code;
}
