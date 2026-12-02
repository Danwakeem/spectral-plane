import { randomBytes } from "node:crypto";
import type { Storage, StoredVersion } from "../storage/storage.js";
import { decodeCursor, encodeCursor } from "./cursor.js";
import { CapabilityError, notFound } from "./errors.js";
import type {
  Artifact,
  GetInput,
  ListInput,
  PublishInput,
  Unvalidated,
  UpdateInput,
  VersionPage,
  VersionSummary,
} from "./types.js";
import { validateHtml, validateId, validateLimit, validatePositiveInteger, validateTitle } from "./validation.js";

export class ArtifactService {
  private readonly storage: Storage;
  private readonly now: () => Date;

  constructor(storage: Storage, now: () => Date = () => new Date()) {
    this.storage = storage;
    this.now = now;
  }

  async publishArtifact(input: Unvalidated<PublishInput>): Promise<Artifact> {
    const title = validateTitle(input.title);
    const html = validateHtml(input.html);
    const id = randomBytes(16).toString("hex");
    const created_at = this.now().toISOString();
    await this.storage.create(id, { version: 1, title, html, created_at });
    return { id, version: 1, title, html, created_at, updated_at: created_at };
  }

  async getArtifact(input: Unvalidated<GetInput>): Promise<Artifact> {
    const id = validateId(input.id);
    const requested = input.version === undefined ? undefined : validatePositiveInteger(input.version, "version");
    const latest = await this.requireLatest(id);
    const version = requested ?? latest;
    if (version > latest) throw notFound("version not found");
    const record = await this.storage.read(id, version);
    const first = version === 1 ? record : await this.storage.readSummary(id, 1);
    return toArtifact(id, record, first.created_at);
  }

  /**
   * Runs every check on the content of an update without touching storage. An adapter
   * that has its own precondition to report calls this first, so that validation errors
   * take precedence.
   */
  validateUpdateContent(input: Pick<Unvalidated<UpdateInput>, "html" | "title">): { html: string; title?: string } {
    const title = input.title === undefined ? undefined : validateTitle(input.title);
    const html = validateHtml(input.html);
    return title === undefined ? { html } : { html, title };
  }

  async updateArtifact(input: Unvalidated<UpdateInput>): Promise<Artifact> {
    const id = validateId(input.id);
    const { html, title: newTitle } = this.validateUpdateContent(input);
    const expected = validatePositiveInteger(input.expected_version, "expected_version");

    const latest = await this.requireLatest(id);
    if (latest !== expected) throw conflict(latest);

    // Versions are immutable, so what is read here stays correct if the append succeeds.
    const title = newTitle ?? (await this.storage.readSummary(id, expected)).title;
    const first = await this.storage.readSummary(id, 1);
    const next: StoredVersion = { version: expected + 1, title, html, created_at: this.now().toISOString() };
    const result = await this.storage.append(id, expected, next);
    if (result === null) throw notFound("artifact not found");
    if (!result.ok) throw conflict(result.currentVersion);
    return toArtifact(id, next, first.created_at);
  }

  async listVersions(input: Unvalidated<ListInput>): Promise<VersionPage> {
    const id = validateId(input.id);
    const limit = validateLimit(input.limit);
    const key = this.storage.cursorKey();
    const after = input.cursor === undefined ? 0 : decodeCursor(key, id, input.cursor);
    const latest = await this.requireLatest(id);

    const last = Math.min(latest, after + limit);
    const versions: VersionSummary[] = [];
    for (let n = after + 1; n <= last; n++) {
      const { version, title, created_at } = await this.storage.readSummary(id, n);
      versions.push({ version, title, created_at });
    }
    return { id, versions, next_cursor: last < latest ? encodeCursor(key, id, last) : null };
  }

  private async requireLatest(id: string): Promise<number> {
    const latest = await this.storage.latestVersion(id);
    if (latest === null) throw notFound("artifact not found");
    return latest;
  }
}

function conflict(currentVersion: number): CapabilityError {
  return new CapabilityError("version_conflict", `the latest version is ${currentVersion}`, currentVersion);
}

function toArtifact(id: string, record: StoredVersion, createdAt: string): Artifact {
  return {
    id,
    version: record.version,
    title: record.title,
    html: record.html,
    created_at: createdAt,
    updated_at: record.created_at,
  };
}
