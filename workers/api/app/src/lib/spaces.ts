import type { SpaceData } from "@/lib/api";

/**
 * What a person may do on the Pages screen of a space, by their role (R-0026 §3). The server refuses the rest anyway; the screen does not offer it.
 * Pinning is for every role. The personal space has no role: the person may do everything there (`PERSONAL`).
 */
export interface Can {
  /** Folders, and filing pages into them (also by drag and drop and the bulk bar's Move). */
  file: boolean;
  /** Making a page public or private, and letting visitors change its data. */
  visibility: boolean;
  /** Archive and put back. */
  archive: boolean;
  /** Sharing one page with a person. */
  share: boolean;
  /** A new page from a template. */
  template: boolean;
}

export const PERSONAL: Can = { file: true, visibility: true, archive: true, share: true, template: true };

export const canIn = (space: SpaceData | null): Can =>
  space === null
    ? PERSONAL
    : { file: space.role !== "viewer", visibility: space.role !== "viewer", template: space.role !== "viewer", archive: space.role === "admin", share: space.role === "admin" };

/** The address of the Pages screen: the personal space has no `space` at all; a shared one carries its id. `more` is the rest of the query (folder, q, tab). */
export function pagesAddress(space: string | null, more: Record<string, string | null | undefined> = {}): string {
  const params = new URLSearchParams();
  if (space !== null) params.set("space", space);
  for (const [name, value] of Object.entries(more)) if (value !== null && value !== undefined && value !== "") params.set(name, value);
  return params.size === 0 ? "/pages" : `/pages?${params}`;
}
