export interface NewArtifact {
  artifactId: string;
  title: string;
  version: number;
  createdAt: string;
  createdBy: string;
  html: Uint8Array;
  sha256: string;
  linkHash: string;
}

export interface ArtifactRecord {
  artifactId: string;
  title: string;
  version: number;
  createdAt: string;
  createdBy: string;
  link: { createdAt: string; revokedAt: string | null } | null;
  /** Newest first. A version without a title of its own shows the artifact's. */
  versions: VersionSummary[];
}

export interface VersionSummary {
  version: number;
  title: string;
  createdAt: string;
  createdBy: string;
  bytes: number;
  sha256: string;
}

/** Persistence the core needs (AP-014). Implemented by the Worker over D1 and R2. */
export interface ArtifactStore {
  /** Stores the version bytes and all rows, all rows or none. */
  create(artifact: NewArtifact): Promise<void>;
  /** The artifact with at most `versionLimit` versions. */
  find(artifactId: string, versionLimit: number): Promise<ArtifactRecord | null>;
  /** The id of the artifact a link was made for, revoked links included. */
  findByLink(linkHash: string): Promise<string | null>;
  creatorOf(artifactId: string): Promise<string | null>;
  /** One version's title and bytes; null if there is no such version or its file was erased. */
  readVersion(artifactId: string, version: number): Promise<{ title: string; html: Uint8Array } | null>;
  /** The bytes an unrevoked link shows: its pinned version, else the current one. */
  readLinked(linkHash: string): Promise<Uint8Array | null>;
}
