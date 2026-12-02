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

/**
 * Input as it arrives from a caller: the field names are fixed, the values are not
 * trusted until the core has validated them.
 */
export type Unvalidated<T> = { [K in keyof T]: unknown };
