import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { ServiceError } from './errors.ts';
import type { Storage, StoredVersion, VersionMeta } from './storage.ts';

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

export interface VersionPage {
  id: string;
  versions: VersionMeta[];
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

/** An input as received from a caller: field names are known, values are checked here. */
export type Unchecked<T> = { [K in keyof T]?: unknown };

function invalid(message: string): ServiceError {
  return new ServiceError('invalid_request', message);
}

function notFound(): ServiceError {
  return new ServiceError('not_found', 'artifact or version not found');
}

function conflict(currentVersion: number): ServiceError {
  return new ServiceError(
    'version_conflict',
    `expected_version does not match the current version ${currentVersion}`,
    currentVersion,
  );
}

function checkId(id: unknown): string {
  if (typeof id !== 'string') throw invalid('id must be a string');
  return id;
}

function checkPositiveInteger(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw invalid(`${name} must be an integer of at least 1`);
  }
  return value;
}

function checkTitle(title: unknown): string {
  if (typeof title !== 'string') throw invalid('title must be a string');
  const trimmed = title.trim();
  if (trimmed === '') throw invalid('title must not be empty');
  // A lone surrogate is not a character and cannot be stored as UTF-8.
  if (!trimmed.isWellFormed()) throw invalid('title must be well-formed Unicode');
  if ([...trimmed].length > MAX_TITLE_CODE_POINTS) {
    throw invalid(`title must be at most ${MAX_TITLE_CODE_POINTS} characters`);
  }
  return trimmed;
}

function checkHtml(html: unknown): string {
  if (typeof html !== 'string' || html === '') throw invalid('html must be a non-empty string');
  if (!html.isWellFormed()) throw invalid('html must be well-formed Unicode');
  if (Buffer.byteLength(html, 'utf8') > MAX_HTML_BYTES) {
    throw new ServiceError('too_large', `html must be at most ${MAX_HTML_BYTES} bytes`);
  }
  return html;
}

/**
 * Validates the content of an update. Exported so that a transport with its own way of supplying
 * expected_version can report invalid content before reporting that the version is missing.
 */
export function checkUpdateContent(input: Unchecked<UpdateInput>): { html: string; title?: string } {
  const title = input.title === undefined ? undefined : checkTitle(input.title);
  const html = checkHtml(input.html);
  return title === undefined ? { html } : { html, title };
}

function toArtifact(id: string, stored: StoredVersion, createdAt: string): Artifact {
  return {
    id,
    version: stored.version,
    title: stored.title,
    html: stored.html,
    created_at: createdAt,
    updated_at: stored.created_at,
  };
}

export class ArtifactService {
  readonly #storage: Storage;
  readonly #now: () => Date;

  constructor(storage: Storage, now: () => Date = () => new Date()) {
    this.#storage = storage;
    this.#now = now;
  }

  async publishArtifact(input: Unchecked<PublishInput>): Promise<Artifact> {
    const title = checkTitle(input.title);
    const html = checkHtml(input.html);
    const first: StoredVersion = { version: 1, title, html, created_at: this.#now().toISOString() };
    const id = randomBytes(16).toString('hex');
    if (!(await this.#storage.create(id, first))) throw new Error('artifact id collision');
    return toArtifact(id, first, first.created_at);
  }

  async getArtifact(input: Unchecked<GetInput>): Promise<Artifact> {
    const id = checkId(input.id);
    const requested =
      input.version === undefined ? undefined : checkPositiveInteger(input.version, 'version');
    const version = requested ?? (await this.#latest(id));
    const stored = await this.#storage.read(id, version);
    if (!stored) throw notFound();
    const createdAt = version === 1 ? stored.created_at : (await this.#meta(id, 1)).created_at;
    return toArtifact(id, stored, createdAt);
  }

  async updateArtifact(input: Unchecked<UpdateInput>): Promise<Artifact> {
    const id = checkId(input.id);
    const content = checkUpdateContent(input);
    const expected = checkPositiveInteger(input.expected_version, 'expected_version');

    const current = await this.#latest(id);
    if (current !== expected) throw conflict(current);

    const next: StoredVersion = {
      version: expected + 1,
      title: content.title ?? (await this.#meta(id, expected)).title,
      html: content.html,
      created_at: this.#now().toISOString(),
    };
    const createdAt = (await this.#meta(id, 1)).created_at;
    // The atomic append decides between concurrent updates; the check above is only a shortcut.
    if (!(await this.#storage.append(id, next))) throw conflict(await this.#latest(id));
    return toArtifact(id, next, createdAt);
  }

  async listVersions(input: Unchecked<ListInput>): Promise<VersionPage> {
    const id = checkId(input.id);
    const limit =
      input.limit === undefined ? DEFAULT_LIMIT : checkPositiveInteger(input.limit, 'limit');
    if (limit > MAX_LIMIT) throw invalid(`limit must be at most ${MAX_LIMIT}`);
    const after = input.cursor === undefined ? 0 : await this.#readCursor(id, input.cursor);

    const latest = await this.#latest(id);
    const last = Math.min(latest, after + limit);
    const versions: VersionMeta[] = [];
    for (let version = after + 1; version <= last; version++) {
      versions.push(await this.#meta(id, version));
    }
    return { id, versions, next_cursor: last < latest ? await this.#makeCursor(id, last) : null };
  }

  async #latest(id: string): Promise<number> {
    const latest = await this.#storage.latestVersion(id);
    if (latest === undefined) throw notFound();
    return latest;
  }

  async #meta(id: string, version: number): Promise<VersionMeta> {
    const meta = await this.#storage.readMeta(id, version);
    if (!meta) throw notFound();
    return meta;
  }

  // A cursor is "<last version seen>.<MAC over artifact id and that number>", so it cannot be
  // forged or moved to another artifact, and it stays valid across restarts.
  async #makeCursor(id: string, after: number): Promise<string> {
    const mac = createHmac('sha256', await this.#storage.secret())
      .update(JSON.stringify([id, after]))
      .digest('base64url');
    return `${after}.${mac}`;
  }

  async #readCursor(id: string, cursor: unknown): Promise<number> {
    if (typeof cursor === 'string') {
      const after = Number(/^([1-9][0-9]{0,15})\./.exec(cursor)?.[1]);
      if (Number.isSafeInteger(after)) {
        const given = Buffer.from(cursor);
        const genuine = Buffer.from(await this.#makeCursor(id, after));
        if (given.length === genuine.length && timingSafeEqual(given, genuine)) return after;
      }
    }
    throw invalid('cursor is not valid for this artifact');
  }
}
