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
}

/** Persistence the core needs (AP-014). Implemented by the Worker over D1 and R2. */
export interface ArtifactStore {
  /** Stores the version bytes and all rows, all rows or none. */
  create(artifact: NewArtifact): Promise<void>;
  find(artifactId: string): Promise<ArtifactRecord | null>;
  /** The bytes an unrevoked link shows: its pinned version, else the current one. */
  readLinked(linkHash: string): Promise<Uint8Array | null>;
}
