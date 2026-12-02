import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { ArtifactError } from './errors.ts';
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

export interface PublishInput {
  title: string;
  html: string;
}
export interface GetInput {
  id: string;
  version?: number;
}
export interface UpdateInput {
  id: string;
  expected_version: number;
  html: string;
  title?: string;
}
export interface ListInput {
  id: string;
  limit?: number;
  cursor?: string;
}

/** Input as received from a caller: the right field names, not yet validated. */
export type Unvalidated<T> = { [K in keyof T]?: unknown };

export class ArtifactService {
  readonly #storage: Storage;

  constructor(storage: Storage) {
    this.#storage = storage;
  }

  async publishArtifact(input: Unvalidated<PublishInput>): Promise<Artifact> {
    const title = validTitle(input.title);
    const html = validHtml(input.html);
    const id = randomBytes(16).toString('hex');
    const created_at = new Date().toISOString();
    await this.#storage.create(id, { title, html, created_at });
    return { id, version: 1, title, html, created_at, updated_at: created_at };
  }

  async getArtifact(input: Unvalidated<GetInput>): Promise<Artifact> {
    const id = validId(input.id);
    const requested = input.version === undefined ? undefined : validPositiveInteger(input.version, 'version');
    const version = requested ?? (await this.#latest(id));
    const record = await this.#storage.read(id, version);
    if (!record) throw notFound();
    const first = version === 1 ? record : await this.#storage.readMeta(id, 1);
    if (!first) throw notFound();
    return toArtifact(id, version, record, first.created_at);
  }

  /**
   * Validates an update without performing it. `expected_version` may be absent, so that an
   * adapter can report validation errors ahead of its own "precondition missing" error.
   */
  validateUpdate(input: Unvalidated<UpdateInput>): void {
    validId(input.id);
    if (input.title !== undefined) validTitle(input.title);
    validHtml(input.html);
    if (input.expected_version !== undefined) {
      validPositiveInteger(input.expected_version, 'expected_version');
    }
  }

  async updateArtifact(input: Unvalidated<UpdateInput>): Promise<Artifact> {
    const id = validId(input.id);
    const newTitle = input.title === undefined ? undefined : validTitle(input.title);
    const html = validHtml(input.html);
    const expected = validPositiveInteger(input.expected_version, 'expected_version');

    const current = await this.#latest(id);
    if (current !== expected) throw conflict(current);
    const previous = await this.#storage.readMeta(id, current);
    const first = await this.#storage.readMeta(id, 1);
    if (!previous || !first) throw notFound();

    const version = current + 1;
    const record: VersionRecord = {
      title: newTitle ?? previous.title,
      html,
      created_at: new Date().toISOString(),
    };
    // The storage append is the compare-and-swap: a concurrent winner makes it return false.
    if (!(await this.#storage.append(id, version, record))) {
      throw conflict(await this.#latest(id));
    }
    return toArtifact(id, version, record, first.created_at);
  }

  async listVersions(input: Unvalidated<ListInput>): Promise<VersionPage> {
    const id = validId(input.id);
    const limit = input.limit === undefined ? DEFAULT_LIMIT : validLimit(input.limit);
    const start = input.cursor === undefined ? 1 : this.#decodeCursor(id, input.cursor);

    const latest = await this.#latest(id);
    const end = Math.min(latest, start + limit - 1);
    const versions: VersionSummary[] = [];
    for (let version = start; version <= end; version++) {
      const meta = await this.#storage.readMeta(id, version);
      if (!meta) throw new Error(`missing version ${version} of artifact ${id}`);
      versions.push({ version, title: meta.title, created_at: meta.created_at });
    }
    return { id, versions, next_cursor: end < latest ? this.#encodeCursor(id, end + 1) : null };
  }

  async #latest(id: string): Promise<number> {
    const latest = await this.#storage.latestVersion(id);
    if (latest === null) throw notFound();
    return latest;
  }

  /** "<next version>.<HMAC over artifact id and next version>" */
  #encodeCursor(id: string, next: number): string {
    const mac = createHmac('sha256', this.#storage.secret).update(`${id}\n${next}`).digest('base64url');
    return `${next}.${mac}`;
  }

  #decodeCursor(id: string, cursor: unknown): number {
    const invalid = new ArtifactError('invalid_request', 'cursor is not valid for this artifact');
    if (typeof cursor !== 'string' || cursor.length > 100) throw invalid;
    const next = Number(/^([1-9][0-9]{0,14})\./.exec(cursor)?.[1]);
    if (!next) throw invalid;
    const expected = Buffer.from(this.#encodeCursor(id, next));
    const actual = Buffer.from(cursor);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw invalid;
    return next;
  }
}

function toArtifact(id: string, version: number, record: VersionRecord, createdAt: string): Artifact {
  return {
    id,
    version,
    title: record.title,
    html: record.html,
    created_at: createdAt,
    updated_at: record.created_at,
  };
}

function notFound(): ArtifactError {
  return new ArtifactError('not_found', 'artifact or version not found');
}

function conflict(current: number): ArtifactError {
  return new ArtifactError('version_conflict', `the latest version is ${current}`, current);
}

function invalid(message: string): ArtifactError {
  return new ArtifactError('invalid_request', message);
}

function validId(id: unknown): string {
  if (typeof id !== 'string') throw invalid('id must be a string');
  return id;
}

function validTitle(title: unknown): string {
  if (typeof title !== 'string') throw invalid('title must be a string');
  const trimmed = title.trim();
  if (trimmed === '') throw invalid('title must not be empty');
  // A code point is at most two UTF-16 units, so the first test avoids spreading huge input.
  if (trimmed.length > MAX_TITLE_CODE_POINTS * 2 || [...trimmed].length > MAX_TITLE_CODE_POINTS) {
    throw invalid(`title must be at most ${MAX_TITLE_CODE_POINTS} characters`);
  }
  return trimmed;
}

function validHtml(html: unknown): string {
  if (typeof html !== 'string' || html === '') throw invalid('html must be a non-empty string');
  if (Buffer.byteLength(html, 'utf8') > MAX_HTML_BYTES) {
    throw new ArtifactError('too_large', `html must be at most ${MAX_HTML_BYTES} bytes`);
  }
  return html;
}

function validPositiveInteger(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw invalid(`${name} must be an integer of at least 1`);
  }
  return value;
}

function validLimit(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAX_LIMIT) {
    throw invalid(`limit must be an integer from 1 to ${MAX_LIMIT}`);
  }
  return value;
}
