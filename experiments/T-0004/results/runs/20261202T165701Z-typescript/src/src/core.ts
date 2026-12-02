import { randomBytes } from "node:crypto";
import type { Artifact, ArtifactStore, VersionSummary } from "./store.js";

export const MAX_TITLE_CODE_POINTS = 200;
export const MAX_HTML_BYTES = 1_048_576;

export type ErrorCode = "invalid_request" | "too_large" | "not_found" | "version_conflict";

export class CapabilityError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    /** Set on version_conflict. */
    readonly currentVersion?: number,
  ) {
    super(message);
  }
}

export interface PublishInput {
  title: string;
  html: string;
}

export interface UpdateInput {
  id: string;
  expectedVersion: number;
  html: string;
  title?: string;
}

// The validators take `unknown`: static types do not protect against untrusted callers.

function validString(value: unknown, field: string): string {
  if (typeof value !== "string") throw new CapabilityError("invalid_request", `${field} must be a string`);
  // Lone surrogates have no UTF-8 encoding, so they could not be returned byte-for-byte.
  if (!value.isWellFormed()) throw new CapabilityError("invalid_request", `${field} must be valid Unicode`);
  return value;
}

function validTitle(value: unknown): string {
  const title = validString(value, "title").trim();
  if (title === "") throw new CapabilityError("invalid_request", "title must not be empty");
  if ([...title].length > MAX_TITLE_CODE_POINTS) {
    throw new CapabilityError("invalid_request", `title must be at most ${MAX_TITLE_CODE_POINTS} characters`);
  }
  return title;
}

function validHtml(value: unknown): string {
  const html = validString(value, "html");
  if (html === "") throw new CapabilityError("invalid_request", "html must not be empty");
  if (Buffer.byteLength(html, "utf8") > MAX_HTML_BYTES) {
    throw new CapabilityError("too_large", `html must be at most ${MAX_HTML_BYTES} bytes`);
  }
  return html;
}

function validVersion(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new CapabilityError("invalid_request", `${field} must be an integer of at least 1`);
  }
  return value;
}

const notFound = () => new CapabilityError("not_found", "artifact or version not found");

const conflict = (current: number) =>
  new CapabilityError("version_conflict", `expected_version is not the latest version (${current})`, current);

export class ArtifactService {
  constructor(
    private readonly store: ArtifactStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async publishArtifact(input: PublishInput): Promise<Artifact> {
    const title = validTitle(input.title);
    const html = validHtml(input.html);
    const at = this.now().toISOString();
    const id = randomBytes(16).toString("base64url");
    const artifact: Artifact = { id, version: 1, title, html, createdAt: at, updatedAt: at };
    if (!(await this.store.append(artifact))) throw new Error("artifact ID collision");
    return artifact;
  }

  async getArtifact(id: string, version?: number): Promise<Artifact> {
    if (version !== undefined) validVersion(version, "version");
    const artifact = await this.store.get(id, version);
    if (!artifact) throw notFound();
    return artifact;
  }

  async updateArtifact(input: UpdateInput): Promise<Artifact> {
    const expected = validVersion(input.expectedVersion, "expected_version");
    const html = validHtml(input.html);
    const title = input.title === undefined ? undefined : validTitle(input.title);

    const latest = await this.getArtifact(input.id);
    if (latest.version !== expected) throw conflict(latest.version);
    const next: Artifact = {
      ...latest,
      version: expected + 1,
      title: title ?? latest.title,
      html,
      updatedAt: this.now().toISOString(),
    };
    // Another update may have won since the read above; the store's atomic append decides.
    if (!(await this.store.append(next))) throw conflict((await this.getArtifact(input.id)).version);
    return next;
  }

  async listVersions(id: string): Promise<VersionSummary[]> {
    const versions = await this.store.list(id);
    if (!versions) throw notFound();
    return versions;
  }
}
