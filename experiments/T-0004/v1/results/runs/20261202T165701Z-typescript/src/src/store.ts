/** One immutable version of an artifact. */
export interface Artifact {
  readonly id: string;
  readonly version: number;
  readonly title: string;
  readonly html: string;
  /** When version 1 was published. */
  readonly createdAt: string;
  /** When this version was created. */
  readonly updatedAt: string;
}

export interface VersionSummary {
  readonly version: number;
  readonly title: string;
  readonly createdAt: string;
}

/** Append-only storage of artifact versions. */
export interface ArtifactStore {
  /**
   * Atomically appends a version, only if `artifact.version` is exactly one more than the
   * number of stored versions for `artifact.id` (so version 1 creates the artifact).
   * Returns false, changing nothing, otherwise. Implementations MUST make the check and
   * the write a single atomic step: this is what makes concurrent updates safe.
   */
  append(artifact: Artifact): Promise<boolean>;
  /** The given version, or the latest if omitted. */
  get(id: string, version?: number): Promise<Artifact | undefined>;
  /** Ascending by version; undefined if the artifact does not exist. */
  list(id: string): Promise<VersionSummary[] | undefined>;
}

export class InMemoryArtifactStore implements ArtifactStore {
  readonly #artifacts = new Map<string, Artifact[]>();

  async append(artifact: Artifact): Promise<boolean> {
    // No await between the check and the write, so this is atomic on the event loop.
    const versions = this.#artifacts.get(artifact.id) ?? [];
    if (artifact.version !== versions.length + 1) return false;
    versions.push(Object.freeze({ ...artifact }));
    this.#artifacts.set(artifact.id, versions);
    return true;
  }

  async get(id: string, version?: number): Promise<Artifact | undefined> {
    const versions = this.#artifacts.get(id);
    return versions?.[(version ?? versions.length) - 1];
  }

  async list(id: string): Promise<VersionSummary[] | undefined> {
    return this.#artifacts
      .get(id)
      ?.map(({ version, title, updatedAt }) => ({ version, title, createdAt: updatedAt }));
  }
}
