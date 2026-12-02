import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { ServiceError } from './errors.ts';
import type { Storage, VersionRecord } from './storage.ts';

export const MAX_TITLE_CODE_POINTS = 200;
export const MAX_HTML_BYTES = 1_048_576;
export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

export interface Artifact {
  id: string;
  version: number;
  title: string;
  html: string;
  created_at: string;
  updated_at: string;
}

export interface VersionSummary {
  version: number;
  title: string;
  created_at: string;
}

export interface VersionPage {
  id: string;
  versions: VersionSummary[];
  next_cursor: string | null;
}

/**
 * The four capabilities. Parameter types describe valid input, but adapters pass through
 * untrusted values, so every argument is also checked at run time.
 */
export class ArtifactService {
  readonly #storage: Storage;
  readonly #cursorKey: Buffer;

  private constructor(storage: Storage, cursorKey: Buffer) {
    this.#storage = storage;
    this.#cursorKey = cursorKey;
  }

  static async create(storage: Storage): Promise<ArtifactService> {
    return new ArtifactService(storage, await storage.secret());
  }

  async publishArtifact(title: string, html: string): Promise<Artifact> {
    const record: VersionRecord = {
      title: checkTitle(title),
      html: checkHtml(html),
      createdAt: new Date().toISOString(),
    };
    const id = randomBytes(16).toString('hex');
    await this.#storage.create(id, record);
    return artifact(id, 1, record, record.createdAt);
  }

  async getArtifact(id: string, version?: number): Promise<Artifact> {
    checkId(id);
    if (version !== undefined) checkPositiveInteger('version', version);
    const latest = await this.#latest(id);
    const wanted = version ?? latest;
    if (wanted > latest) throw new ServiceError('not_found', 'no such version');
    const record = await this.#storage.read(id, wanted);
    const first = await this.#storage.readMeta(id, 1);
    if (!record || !first) throw new ServiceError('not_found', 'no such version');
    return artifact(id, wanted, record, first.createdAt);
  }

  /** The input checks of an update that do not depend on `expected_version`. */
  checkRevision(html: string, title?: string): void {
    if (title !== undefined) checkTitle(title);
    checkHtml(html);
  }

  async updateArtifact(
    id: string,
    expectedVersion: number,
    html: string,
    title?: string,
  ): Promise<Artifact> {
    checkId(id);
    checkPositiveInteger('expected_version', expectedVersion);
    const newTitle = title === undefined ? undefined : checkTitle(title);
    checkHtml(html);

    const latest = await this.#latest(id);
    if (latest !== expectedVersion) throw conflict(latest);
    const previous = await this.#storage.readMeta(id, latest);
    const first = await this.#storage.readMeta(id, 1);
    if (!previous || !first) throw new Error(`missing version of artifact ${id}`);

    const record: VersionRecord = {
      title: newTitle ?? previous.title,
      html,
      createdAt: new Date().toISOString(),
    };
    // The check above is only a fast path; append is what decides between concurrent writers.
    if (!(await this.#storage.append(id, latest + 1, record))) {
      throw conflict(await this.#latest(id));
    }
    return artifact(id, latest + 1, record, first.createdAt);
  }

  async listVersions(id: string, limit?: number, cursor?: string): Promise<VersionPage> {
    checkId(id);
    const size = limit === undefined ? DEFAULT_LIMIT : limit;
    if (!Number.isInteger(size) || size < 1 || size > MAX_LIMIT) {
      throw invalid(`limit must be an integer from 1 to ${MAX_LIMIT}`);
    }
    const after = cursor === undefined ? 0 : this.#readCursor(id, cursor);

    const latest = await this.#latest(id);
    const last = Math.min(latest, after + size);
    const versions: VersionSummary[] = [];
    for (let version = after + 1; version <= last; version++) {
      const meta = await this.#storage.readMeta(id, version);
      if (!meta) throw new Error(`missing version ${version} of artifact ${id}`);
      versions.push({ version, title: meta.title, created_at: meta.createdAt });
    }
    return { id, versions, next_cursor: last < latest ? this.#makeCursor(id, last) : null };
  }

  async #latest(id: string): Promise<number> {
    const latest = await this.#storage.latestVersion(id);
    if (latest === null) throw new ServiceError('not_found', 'no such artifact');
    return latest;
  }

  /** `<last version seen>.<MAC binding it to this artifact>` */
  #makeCursor(id: string, after: number): string {
    const mac = createHmac('sha256', this.#cursorKey)
      .update(JSON.stringify([id, after]))
      .digest('base64url');
    return `${after}.${mac}`;
  }

  #readCursor(id: string, cursor: unknown): number {
    if (typeof cursor === 'string') {
      const after = Number(cursor.slice(0, cursor.indexOf('.')));
      if (Number.isSafeInteger(after) && after >= 1) {
        const expected = Buffer.from(this.#makeCursor(id, after));
        const actual = Buffer.from(cursor);
        if (expected.length === actual.length && timingSafeEqual(expected, actual)) return after;
      }
    }
    throw invalid('cursor is not valid for this artifact');
  }
}

function artifact(id: string, version: number, record: VersionRecord, createdAt: string): Artifact {
  return {
    id,
    version,
    title: record.title,
    html: record.html,
    created_at: createdAt,
    updated_at: record.createdAt,
  };
}

function invalid(message: string): ServiceError {
  return new ServiceError('invalid_request', message);
}

function conflict(latest: number): ServiceError {
  return new ServiceError('version_conflict', `the latest version is ${latest}`, latest);
}

function checkId(id: unknown): void {
  if (typeof id !== 'string') throw invalid('id must be a string');
}

function checkPositiveInteger(name: string, value: unknown): void {
  if (!Number.isInteger(value) || (value as number) < 1) {
    throw invalid(`${name} must be an integer of at least 1`);
  }
}

/** Returns the trimmed title. */
function checkTitle(title: unknown): string {
  if (typeof title !== 'string') throw invalid('title must be a string');
  if (!title.isWellFormed()) throw invalid('title must not contain unpaired surrogates');
  const trimmed = title.trim();
  if (trimmed === '') throw invalid('title must not be empty');
  // A code point is at most two UTF-16 units, which bounds the work done on huge input.
  if (trimmed.length > 2 * MAX_TITLE_CODE_POINTS || [...trimmed].length > MAX_TITLE_CODE_POINTS) {
    throw invalid(`title must be at most ${MAX_TITLE_CODE_POINTS} characters`);
  }
  return trimmed;
}

function checkHtml(html: unknown): string {
  if (typeof html !== 'string' || html === '') throw invalid('html must be a non-empty string');
  // Unpaired surrogates have no UTF-8 encoding, so they could not be returned unchanged.
  if (!html.isWellFormed()) throw invalid('html must not contain unpaired surrogates');
  if (Buffer.byteLength(html, 'utf8') > MAX_HTML_BYTES) {
    throw new ServiceError('too_large', `html must be at most ${MAX_HTML_BYTES} bytes`);
  }
  return html;
}
